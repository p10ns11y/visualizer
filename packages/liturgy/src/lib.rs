use std::cmp::Ordering;
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

mod flow;
mod json;

pub use flow::{FlowReport, check_flow, check_main};

#[derive(Debug)]
pub struct LiturgyError {
    message: String,
}

impl LiturgyError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }
}

impl std::fmt::Display for LiturgyError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for LiturgyError {}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Alias {
    Pstack,
    UbMode,
}

impl Alias {
    fn parse(text: &str) -> Result<Self, LiturgyError> {
        match text {
            "pstack" => Ok(Self::Pstack),
            "ub-mode" => Ok(Self::UbMode),
            _ => Err(LiturgyError::new(format!("unknown source alias: {text}"))),
        }
    }

    fn rank(self) -> u8 {
        match self {
            Self::Pstack | Self::UbMode => 0,
        }
    }
}

#[derive(Clone)]
struct Node {
    name: String,
    id: String,
    description: String,
    rank: u8,
    digest: String,
    path: String,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct RevRank(u8);

impl PartialOrd for RevRank {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for RevRank {
    fn cmp(&self, other: &Self) -> Ordering {
        other.0.cmp(&self.0)
    }
}

pub fn index_bytes(repo: &Path) -> Result<Vec<u8>, LiturgyError> {
    let sources = read_table(&repo.join("packages/liturgy/sources.tsv"))?;
    let external = read_table(&repo.join("packages/liturgy/external.tsv"))?;
    let mut merged: BTreeMap<(String, String), Node> = BTreeMap::new();
    for row in sources.iter().skip(1) {
        if row.is_empty() || row.iter().all(|cell| cell.is_empty()) {
            continue;
        }
        if row.len() < 3 {
            return Err(LiturgyError::new("sources.tsv row is short"));
        }
        let alias = Alias::parse(&row[0])?;
        load_external(&external, alias, &mut merged)?;
    }
    let mut ordered: BTreeMap<(String, RevRank, String), Node> = BTreeMap::new();
    for node in merged.into_values() {
        ordered.insert(
            (node.id.clone(), RevRank(node.rank), node.digest.clone()),
            node,
        );
    }
    let mut out = String::from("name\tid\tdescription\tr\tdigest\n");
    for node in ordered.values() {
        out.push_str(&node.name);
        out.push('\t');
        out.push_str(&node.id);
        out.push('\t');
        out.push_str(&node.description);
        out.push('\t');
        out.push_str(&node.rank.to_string());
        out.push('\t');
        out.push_str(&node.digest);
        out.push('\n');
    }
    Ok(out.into_bytes())
}

fn insert_node(merged: &mut BTreeMap<(String, String), Node>, node: Node) {
    let key = (node.id.clone(), node.digest.clone());
    match merged.get(&key) {
        Some(existing) if existing.rank == node.rank && existing.path <= node.path => {}
        _ => {
            merged.insert(key, node);
        }
    }
}

fn load_external(
    table: &[Vec<String>],
    alias: Alias,
    merged: &mut BTreeMap<(String, String), Node>,
) -> Result<(), LiturgyError> {
    let name = match alias {
        Alias::Pstack => "pstack",
        Alias::UbMode => "ub-mode",
    };
    let mut found = false;
    for row in table.iter().skip(1) {
        if row.is_empty() || row.iter().all(|cell| cell.is_empty()) {
            continue;
        }
        if row.len() < 6 {
            return Err(LiturgyError::new("external.tsv row is short"));
        }
        if row[0] != name {
            continue;
        }
        found = true;
        let digest = row[4].trim();
        if digest.len() != 64 || !digest.chars().all(|ch| ch.is_ascii_hexdigit()) {
            return Err(LiturgyError::new(format!("bad digest for {}", row[1])));
        }
        insert_node(
            merged,
            Node {
                name: sanitize(&row[2]),
                id: sanitize(&row[1]),
                description: sanitize(&row[5]),
                rank: alias.rank(),
                digest: digest.to_ascii_lowercase(),
                path: row[3].clone(),
            },
        );
    }
    if !found {
        return Err(LiturgyError::new(format!("no external rows for {name}")));
    }
    Ok(())
}

fn collapse(text: &str) -> String {
    let mut out = String::new();
    let mut pending = false;
    for ch in text.chars() {
        if ch.is_whitespace() {
            pending = !out.is_empty();
        } else {
            if pending {
                out.push(' ');
                pending = false;
            }
            out.push(ch);
        }
    }
    out
}

fn sanitize(text: &str) -> String {
    collapse(&text.replace(['\t', '\r', '\n'], " "))
}

fn read_table(path: &Path) -> Result<Vec<Vec<String>>, LiturgyError> {
    let text = fs::read_to_string(path)
        .map_err(|error| LiturgyError::new(format!("read {}: {error}", path.display())))?;
    let mut rows = Vec::new();
    for line in text.split('\n') {
        if line.is_empty() {
            continue;
        }
        rows.push(line.split('\t').map(ToString::to_string).collect());
    }
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::index_bytes;
    use std::path::PathBuf;

    fn repo() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .and_then(|path| path.parent())
            .expect("repo root")
            .to_path_buf()
    }

    #[test]
    fn index_matches_the_committed_bytes() {
        let root = repo();
        let once = index_bytes(&root).expect("index");
        let twice = index_bytes(&root).expect("index again");
        assert_eq!(once, twice);
        let golden = std::fs::read(root.join("packages/liturgy/index.tsv")).expect("golden");
        assert_eq!(once, golden);
        let text = String::from_utf8(once).expect("utf-8");
        let mut ids = Vec::new();
        for (index, line) in text.lines().enumerate() {
            let cells: Vec<_> = line.split('\t').collect();
            assert_eq!(cells.len(), 5, "{line}");
            if index == 0 {
                assert_eq!(line, "name\tid\tdescription\tr\tdigest");
                continue;
            }
            ids.push(cells[1].to_string());
            assert!(cells[4].len() == 64);
        }
        let mut sorted = ids.clone();
        sorted.sort();
        assert_eq!(ids, sorted);
    }

    #[test]
    fn house_tree_sources_are_present_or_the_branch_is_gone() {
        let sources =
            std::fs::read_to_string(repo().join("packages/liturgy/sources.tsv")).expect("sources");
        let has_house = sources.lines().any(|line| {
            line.starts_with("plugins\t")
                || line.starts_with("skills\t")
                || line.starts_with("ensembly-marketplaces\t")
        });
        let lib = std::fs::read_to_string(repo().join("packages/liturgy/src/lib.rs")).expect("lib");
        let has_branch = lib
            .lines()
            .any(|line| line.contains("missing house tree") && !line.contains("line.contains"));
        assert!(
            has_house || !has_branch,
            "index_bytes house-tree branch is unreachable because sources.tsv is external only"
        );
    }

    #[test]
    fn equal_rank_keeps_the_lesser_path() {
        let digest = "ab".repeat(32);
        assert_eq!(
            merged_name(&[("a/path", "Alpha"), ("b/path", "Beta")], &digest),
            "Alpha"
        );
        assert_eq!(
            merged_name(&[("b/path", "Beta"), ("a/path", "Alpha")], &digest),
            "Alpha"
        );
    }

    fn merged_name(rows: &[(&str, &str)], digest: &str) -> String {
        let root = std::env::temp_dir().join(format!(
            "liturgy-{}-{}",
            std::process::id(),
            rows[0].0.replace('/', "-")
        ));
        let liturgy = root.join("packages/liturgy");
        std::fs::create_dir_all(&liturgy).expect("dir");
        std::fs::write(
            liturgy.join("sources.tsv"),
            "alias\tref\troot\npstack\tref\tpstack\n",
        )
        .expect("sources");
        let mut external = String::from("alias\tid\tname\tpath\tdigest\tsentence\n");
        for (path, name) in rows {
            external.push_str(&format!(
                "pstack\tsame\t{name}\t{path}\t{digest}\tFrom {name}.\n"
            ));
        }
        std::fs::write(liturgy.join("external.tsv"), external).expect("external");
        let indexed = index_bytes(&root);
        let _ = std::fs::remove_dir_all(&root);
        let text = String::from_utf8(indexed.expect("index")).expect("utf8");
        let line = text.lines().nth(1).expect("row");
        assert_eq!(text.lines().count(), 2, "{text}");
        line.split('\t').next().expect("name").to_string()
    }
}
