//! Reads every `<testcase>` from a JUnit XML report, the one format all four
//! test runners write.

use std::collections::HashMap;

use crate::pattern;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Passed,
    Failed,
    Skipped,
}

#[derive(Debug, Clone)]
pub struct TestCase {
    pub name: String,
    pub file: Option<String>,
    pub classname: Option<String>,
    pub status: Status,
    /// Requirement IDs claimed in the test's title, e.g. `[ISSUES-R012]`.
    pub tags: Vec<String>,
    pub report: String,
}

fn decode_entities(text: &str) -> String {
    pattern!(r"&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z0-9_]+);")
        .replace_all(text, |found: &regex::Captures| {
            let whole = &found[0];
            let body = &found[1];
            let decoded = if let Some(hex) = body.strip_prefix("#x").or_else(|| body.strip_prefix("#X")) {
                u32::from_str_radix(hex, 16).ok().and_then(char::from_u32).map(String::from)
            } else if let Some(decimal) = body.strip_prefix('#') {
                decimal.parse::<u32>().ok().and_then(char::from_u32).map(String::from)
            } else {
                match body {
                    "lt" => Some("<".into()),
                    "gt" => Some(">".into()),
                    "amp" => Some("&".into()),
                    "quot" => Some("\"".into()),
                    "apos" => Some("'".into()),
                    _ => None,
                }
            };
            decoded.unwrap_or_else(|| whole.to_string())
        })
        .into_owned()
}

fn parse_attributes(tag: &str) -> HashMap<String, String> {
    let mut attributes = HashMap::new();
    for found in pattern!(r#"([A-Za-z0-9_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')"#).captures_iter(tag) {
        let value = found.get(2).or_else(|| found.get(3)).map_or("", |value| value.as_str());
        attributes.insert(found[1].to_string(), decode_entities(value));
    }
    attributes
}

/// Index of the `>` that closes a start tag, skipping any inside quoted attribute values.
fn end_of_tag(xml: &[u8], from: usize) -> usize {
    let mut quote = 0u8;
    for (index, &byte) in xml.iter().enumerate().skip(from) {
        if quote != 0 {
            if byte == quote {
                quote = 0;
            }
        } else if byte == b'"' || byte == b'\'' {
            quote = byte;
        } else if byte == b'>' {
            return index;
        }
    }
    xml.len()
}

pub fn parse_junit(source: &str, report: &str) -> Vec<TestCase> {
    let xml = pattern!(r"(?s)<!\[CDATA\[.*?\]\]>").replace_all(source, "");
    let xml = pattern!(r"(?s)<!--.*?-->").replace_all(&xml, "").into_owned();
    let bytes = xml.as_bytes();
    let open = "<testcase";
    let mut cases = vec![];
    let mut pos = 0;
    while let Some(found) = xml[pos..].find(open) {
        let tag_start = pos + found + open.len();
        if !matches!(bytes.get(tag_start), Some(b' ' | b'\t' | b'\n' | b'\r' | b'\x0c' | b'/' | b'>')) {
            pos = tag_start;
            continue;
        }
        let tag_end = end_of_tag(bytes, tag_start);
        let tag = &xml[tag_start..tag_end];
        pos = (tag_end + 1).min(xml.len());
        let mut body = "";
        if !tag.trim_end().ends_with('/') {
            let body_end = xml[pos..].find("</testcase>").map_or(xml.len(), |close| pos + close);
            body = &xml[pos..body_end];
            pos = body_end;
        }
        let mut attributes = parse_attributes(tag);
        let name = attributes.remove("name").unwrap_or_default();
        let status = if pattern!(r"<skipped[\s/>]").is_match(body) {
            Status::Skipped
        } else if pattern!(r"<(failure|error)[\s/>]").is_match(body) {
            Status::Failed
        } else {
            Status::Passed
        };
        let tags = pattern!(r"\[([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-R[0-9]{3,})\]")
            .captures_iter(&name)
            .map(|tag| tag[1].to_string())
            .collect();
        cases.push(TestCase {
            file: attributes.remove("file"),
            classname: attributes.remove("classname"),
            name,
            status,
            tags,
            report: report.to_string(),
        });
    }
    cases
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn survives_quoted_angle_brackets_entities_and_cdata() {
        let xml = r#"<testsuite>
		<testcase name="[A-R001] a &gt; b &amp; &quot;c&quot;" file='x > y.ts'/>
		<testcase name="[A-R002] [B-C-R010] two tags"><system-out><![CDATA[<failure> </testcase>]]></system-out></testcase>
		<testcase name="broken"><error message="boom"/></testcase>
		<testcases name="not a testcase"/>
	</testsuite>"#;
        let cases = parse_junit(xml, "r.xml");
        let seen: Vec<(&str, Status, Vec<String>)> =
            cases.iter().map(|case| (case.name.as_str(), case.status, case.tags.clone())).collect();
        assert_eq!(
            seen,
            [
                ("[A-R001] a > b & \"c\"", Status::Passed, vec!["A-R001".to_string()]),
                ("[A-R002] [B-C-R010] two tags", Status::Passed, vec!["A-R002".into(), "B-C-R010".into()]),
                ("broken", Status::Failed, vec![]),
            ]
        );
        assert_eq!(cases[0].file.as_deref(), Some("x > y.ts"));
    }
}
