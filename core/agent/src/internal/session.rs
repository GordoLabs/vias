//! The session an agent acts with: the one a person started with
//! `<app> login`. It is the same `core/auth` session the screen uses, kept in
//! a file only that person can read. The password is never kept.

use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::time::Duration;

use serde_json::{Map, Value, json};

use super::operations::{Operation, UsageError, to_request};
use crate::App;

/// Where core/auth's built-in authenticator serves sign-in.
const AUTH_PATH: &str = "/api/auth";

#[derive(Debug, Clone)]
pub struct Session {
    /// The app's origin, such as `https://issues.example.com`.
    pub url: String,
    /// The `Cookie` header that carries the session.
    pub cookie: String,
    pub user: Value,
}

pub struct Reply {
    pub status: u16,
    pub body: Value,
}

/// The API could not be reached at all.
#[derive(Debug)]
pub struct Unreachable(pub String);

pub enum CallError {
    Usage(UsageError),
    Unreachable(Unreachable),
}

/// Which surface a request came through, so the API can tell an assistant's
/// request from the person's own (AGENT-R007).
#[derive(Clone)]
pub struct Surface {
    pub name: &'static str,
    pub client: Option<String>,
}

fn user_of(value: &Value) -> Value {
    json!({ "id": value["id"], "name": value["name"], "email": value["email"] })
}

pub fn session_file(app: &App) -> PathBuf {
    if let Some(file) = std::env::var_os(format!("{}_SESSION_FILE", app.env_prefix)) {
        return PathBuf::from(file);
    }
    config_dir().join(app.name).join("session.json")
}

/// The per-user configuration directory: `%APPDATA%` on Windows, whose ACL
/// admits only that user (and the system's administrators); otherwise
/// `$XDG_CONFIG_HOME`, or `~/.config`.
fn config_dir() -> PathBuf {
    if cfg!(windows) {
        if let Some(dir) = std::env::var_os("APPDATA") {
            return PathBuf::from(dir);
        }
    }
    if let Some(dir) = std::env::var_os("XDG_CONFIG_HOME").filter(|dir| !dir.is_empty()) {
        return PathBuf::from(dir);
    }
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).unwrap_or_default();
    PathBuf::from(home).join(".config")
}

pub fn load(app: &App) -> Option<Session> {
    let text = fs::read_to_string(session_file(app)).ok()?;
    let value: Value = serde_json::from_str(&text).ok()?;
    Some(Session {
        url: value["url"].as_str()?.to_string(),
        cookie: value["cookie"].as_str()?.to_string(),
        user: value["user"].clone(),
    })
}

fn save(app: &App, session: &Session) -> std::io::Result<()> {
    let file = session_file(app);
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent)?;
        restrict(parent, 0o700)?;
    }
    let text =
        serde_json::to_string_pretty(&json!({ "url": session.url, "cookie": session.cookie, "user": session.user }))?;
    write_private(&file, &format!("{text}\n"))
}

#[cfg(unix)]
fn restrict(path: &std::path::Path, mode: u32) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(mode))
}

#[cfg(not(unix))]
fn restrict(_path: &std::path::Path, _mode: u32) -> std::io::Result<()> {
    Ok(())
}

#[cfg(unix)]
fn write_private(file: &std::path::Path, text: &str) -> std::io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let mut handle = fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(file)?;
    // `mode` applies only when the file is created.
    restrict(file, 0o600)?;
    handle.write_all(text.as_bytes())
}

#[cfg(not(unix))]
fn write_private(file: &std::path::Path, text: &str) -> std::io::Result<()> {
    fs::write(file, text)
}

struct Response {
    status: u16,
    set_cookies: Vec<String>,
    body: Value,
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(Duration::from_secs(30)).redirects(0).build()
}

fn send(
    app: &App,
    base: &str,
    method: &str,
    path: &str,
    headers: &[(&str, String)],
    body: Option<&Value>,
) -> Result<Response, Unreachable> {
    let unreachable = || Unreachable(format!("The {} at {base} could not be reached.", app.title));
    let url = url::Url::parse(base).and_then(|base| base.join(path)).map_err(|_| unreachable())?;
    let mut request =
        agent().request(method, url.as_str()).set("user-agent", &format!("{}/{} (vias-agent)", app.name, app.version));
    for (name, value) in headers {
        request = request.set(name, value);
    }
    let result = match body {
        Some(body) => request.set("content-type", "application/json").send_string(&body.to_string()),
        None => request.call(),
    };
    let response = match result {
        Ok(response) => response,
        Err(ureq::Error::Status(_, response)) => response,
        Err(ureq::Error::Transport(error)) => {
            return Err(Unreachable(format!("The {} at {base} could not be reached ({error}).", app.title)));
        }
    };
    let status = response.status();
    let set_cookies = response.all("set-cookie").into_iter().map(String::from).collect();
    let mut text = String::new();
    let _ = response.into_reader().take(64 * 1024 * 1024).read_to_string(&mut text);
    let body = serde_json::from_str(&text).unwrap_or(Value::Null);
    Ok(Response { status, set_cookies, body })
}

/// The origin of an address, such as `https://issues.example.com`.
pub fn origin(address: &str) -> Option<String> {
    let url = url::Url::parse(address).ok()?;
    match url.origin() {
        origin @ url::Origin::Tuple(..) => Some(origin.ascii_serialization()),
        url::Origin::Opaque(_) => None,
    }
}

/// Signs in and saves the session. `Ok(None)` when the email or the password
/// is wrong; core/auth never says which.
pub fn sign_in(app: &App, origin: &str, email: &str, password: &str) -> Result<Option<Session>, Unreachable> {
    let response = send(
        app,
        origin,
        "POST",
        &format!("{AUTH_PATH}/sign-in/email"),
        // Sign-in refuses a request that does not name the app's own origin.
        &[("origin", origin.to_string())],
        Some(&json!({ "email": email, "password": password })),
    )?;
    if !(200..300).contains(&response.status) || !response.body["user"].is_object() {
        return Ok(None);
    }
    let cookie = response
        .set_cookies
        .iter()
        .map(|set| set.split(';').next().unwrap_or("").trim().to_string())
        .filter(|pair| !pair.is_empty())
        .collect::<Vec<_>>()
        .join("; ");
    if cookie.is_empty() {
        return Ok(None);
    }
    let session = Session { url: origin.to_string(), cookie, user: user_of(&response.body["user"]) };
    save(app, &session).map_err(|error| Unreachable(format!("The session could not be saved: {error}")))?;
    Ok(Some(session))
}

/// Ends the session at the API, then forgets it here, even if the API could
/// not be reached.
pub fn sign_out(app: &App) -> Result<(), Unreachable> {
    let session = load(app);
    let result = match &session {
        Some(session) => send(
            app,
            &session.url,
            "POST",
            &format!("{AUTH_PATH}/sign-out"),
            &[("origin", session.url.clone()), ("cookie", session.cookie.clone())],
            Some(&json!({})),
        )
        .map(|_| ()),
        None => Ok(()),
    };
    let _ = fs::remove_file(session_file(app));
    result
}

/// The user the saved session still belongs to, or `None` once it has ended.
pub fn current_user(app: &App, session: &Session) -> Result<Option<Value>, Unreachable> {
    let response = send(
        app,
        &session.url,
        "GET",
        &format!("{AUTH_PATH}/get-session"),
        &[("cookie", session.cookie.clone())],
        None,
    )?;
    Ok(response.body["user"].is_object().then(|| user_of(&response.body["user"])))
}

/// What a tool or command answers when nobody is signed in.
pub fn not_signed_in(app: &App) -> Reply {
    Reply {
        status: 401,
        body: json!({ "error": {
            "code": "unauthenticated",
            "message": format!("Nobody is signed in. Ask the person to run `{} login` in a terminal, then try again.", app.command),
        }}),
    }
}

/// Calls one operation as the signed-in user.
pub fn call(
    app: &App,
    session: Option<&Session>,
    operation: &Operation,
    args: &Map<String, Value>,
    surface: &Surface,
) -> Result<Reply, CallError> {
    let request = to_request(operation, args).map_err(CallError::Usage)?;
    let Some(session) = session else { return Ok(not_signed_in(app)) };
    let mut headers = vec![("cookie", session.cookie.clone()), ("x-vias-surface", surface.name.to_string())];
    if let Some(client) = &surface.client {
        headers.push(("x-vias-client", client.clone()));
    }
    let response = send(app, &session.url, &request.method, &request.path, &headers, request.body.as_ref())
        .map_err(CallError::Unreachable)?;
    // The API's own message says nobody is signed in; an agent also needs to
    // know what the person must do about it.
    if response.status == 401 {
        return Ok(not_signed_in(app));
    }
    Ok(Reply { status: response.status, body: response.body })
}
