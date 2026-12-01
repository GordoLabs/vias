//! Repo-relative paths, always with `/`, whatever the operating system:
//! the same answers as Node's `path.posix`.

/// Resolves `.` and `..` segments. A leading `..` that cannot be resolved is
/// kept, and so is a trailing `/`.
pub fn normalize(path: &str) -> String {
    if path.is_empty() {
        return ".".into();
    }
    let absolute = path.starts_with('/');
    let trailing = path.ends_with('/');
    let mut parts: Vec<&str> = vec![];
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                if parts.last().is_some_and(|last| *last != "..") {
                    parts.pop();
                } else if !absolute {
                    parts.push("..");
                }
            }
            _ => parts.push(part),
        }
    }
    let mut out = parts.join("/");
    if out.is_empty() && !absolute {
        out = ".".into();
    }
    if trailing && out != "." && !out.is_empty() {
        out.push('/');
    } else if trailing && out == "." {
        out = "./".into();
    }
    if absolute { format!("/{out}") } else { out }
}

/// Joins segments with `/`, skipping empty ones, then normalizes.
pub fn join(parts: &[&str]) -> String {
    let joined: Vec<&str> = parts.iter().copied().filter(|part| !part.is_empty()).collect();
    if joined.is_empty() { ".".into() } else { normalize(&joined.join("/")) }
}

pub fn dirname(path: &str) -> String {
    let trimmed = path.trim_end_matches('/');
    match trimmed.rfind('/') {
        None if path.starts_with('/') => "/".into(),
        None => ".".into(),
        Some(0) => "/".into(),
        Some(index) => trimmed[..index].to_string(),
    }
}

pub fn basename(path: &str) -> &str {
    let trimmed = path.trim_end_matches('/');
    trimmed.rsplit('/').next().unwrap_or(trimmed)
}

/// The extension with its dot, or empty. A leading dot is not an extension.
pub fn extname(path: &str) -> &str {
    let name = basename(path);
    match name.rfind('.') {
        Some(index) if index > 0 => &name[index..],
        _ => "",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_node_path_posix() {
        assert_eq!(normalize("core/auth/src/../../../packs/ops/x.ts"), "packs/ops/x.ts");
        assert_eq!(normalize("../a"), "../a");
        assert_eq!(normalize("a/b/"), "a/b/");
        assert_eq!(normalize("a/.."), ".");
        assert_eq!(join(&["core/auth", "", "x"]), "core/auth/x");
        assert_eq!(dirname("a/b/c.ts"), "a/b");
        assert_eq!(dirname("c.ts"), ".");
        assert_eq!(basename("a/b/package.json"), "package.json");
        assert_eq!(extname("a/b.test.ts"), ".ts");
        assert_eq!(extname("a/.eslintrc"), "");
    }
}
