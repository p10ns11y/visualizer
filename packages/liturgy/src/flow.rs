use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use crate::LiturgyError;
use crate::json::{Json, parse};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Parallel,
    Compound,
    Atomic,
}

struct Node {
    name: String,
    parent: Option<String>,
    initial: Option<String>,
    kind: Kind,
    children: Vec<String>,
    on: BTreeMap<String, Vec<String>>,
}

struct Machine {
    root: String,
    nodes: BTreeMap<String, Node>,
}

#[derive(Clone)]
struct Config {
    key: String,
    active: BTreeSet<String>,
}

pub struct FlowReport {
    pub states: usize,
    pub transitions: usize,
    pub diffs: usize,
    pub views: usize,
    pub missing_views: usize,
    pub findings: Vec<String>,
    pub body: String,
}

type Edge = (String, String, String);

struct Oracle {
    states: BTreeSet<String>,
    edges: BTreeSet<Edge>,
}

pub fn check_main(repo: &Path) -> Result<FlowReport, LiturgyError> {
    let root = repo.join("packages/liturgy/fixtures/main");
    check_flow(
        &read(&root.join("machine.json"))?,
        &read(&root.join("views.json"))?,
        &read(&root.join("oracle.tsv"))?,
        &read(&root.join("choreography.tsv"))?,
    )
}

pub fn check_flow(
    machine_json: &str,
    views_json: &str,
    oracle_text: &str,
    choreography_text: &str,
) -> Result<FlowReport, LiturgyError> {
    let machine = Machine::read(machine_json)?;
    let views = read_views(views_json)?;
    let oracle = read_oracle(oracle_text)?;
    let choreography = read_choreography(choreography_text)?;
    let mut findings = BTreeSet::new();
    for (id, node) in &machine.nodes {
        for (event, targets) in &node.on {
            if targets.len() > 1 {
                findings.insert(format!("duplicate-event {id} {event}"));
            }
        }
    }
    let stage_region = format!("{}.stage", machine.root);
    let mode_region = format!("{}.mode", machine.root);
    let stage_node = machine
        .nodes
        .get(&stage_region)
        .ok_or_else(|| LiturgyError::new("missing stage region"))?;
    for child in &stage_node.children {
        if !machine.has_transition(child) {
            findings.insert(format!("dead-end {child}"));
        }
    }
    let (states, edges) = machine.walk()?;
    let mut reached = BTreeSet::new();
    for config in &states {
        for atomic in &config.active {
            let mut current = Some(atomic.clone());
            while let Some(id) = current {
                reached.insert(id.clone());
                current = machine.nodes.get(&id).and_then(|node| node.parent.clone());
            }
        }
    }
    for id in machine.nodes.keys() {
        if !reached.contains(id) {
            findings.insert(format!("unreachable-state {id}"));
        }
    }
    let mut present = 0usize;
    let mut missing = 0usize;
    let stages = machine.child_names(&stage_region)?;
    let modes = machine.child_names(&mode_region)?;
    for mode in &modes {
        for stage in &stages {
            match views.get(mode).and_then(|row| row.get(stage)) {
                Some(true) => present += 1,
                _ => {
                    missing += 1;
                    findings.insert(format!("missing-view {mode}/{stage}"));
                }
            }
        }
    }
    let walked_states: BTreeSet<String> = states.iter().map(|config| config.key.clone()).collect();
    let walked_edges = edges;
    for state in oracle.states.difference(&walked_states) {
        findings.insert(format!("missing-state {state}"));
    }
    for state in walked_states.difference(&oracle.states) {
        findings.insert(format!("extra-state {state}"));
    }
    for (from, event, to) in oracle.edges.difference(&walked_edges) {
        findings.insert(format!("missing-transition {from} {event} {to}"));
    }
    for (from, event, to) in walked_edges.difference(&oracle.edges) {
        let known = oracle
            .edges
            .iter()
            .any(|(oracle_from, oracle_event, _)| oracle_from == from && oracle_event == event);
        if known {
            findings.insert(format!("wrong-target {from} {event} {to}"));
        } else {
            findings.insert(format!("extra-transition {from} {event} {to}"));
        }
    }
    findings.extend(choreography_findings(&oracle, &choreography)?);
    let diffs = oracle.states.symmetric_difference(&walked_states).count()
        + oracle.edges.symmetric_difference(&walked_edges).count();
    let finding_list: Vec<String> = findings.into_iter().collect();
    let mut report = FlowReport {
        states: walked_states.len(),
        transitions: walked_edges.len(),
        diffs,
        views: present,
        missing_views: missing,
        findings: finding_list,
        body: String::new(),
    };
    report.body = render(&report, &walked_states, &walked_edges);
    Ok(report)
}

fn render(report: &FlowReport, state_keys: &BTreeSet<String>, edges: &BTreeSet<Edge>) -> String {
    let mut out = String::new();
    out.push_str(&format!("states {}\n", report.states));
    out.push_str(&format!("transitions {}\n", report.transitions));
    out.push_str(&format!("diffs {}\n", report.diffs));
    out.push_str(&format!("findings {}\n", report.findings.len()));
    out.push_str(&format!("views {}\n", report.views));
    out.push_str(&format!("missing-views {}\n", report.missing_views));
    for state in state_keys {
        out.push_str("state ");
        out.push_str(state);
        out.push('\n');
    }
    for (from, event, to) in edges {
        out.push_str(&format!("edge {from} {event} {to}\n"));
    }
    for finding in &report.findings {
        out.push_str("finding ");
        out.push_str(finding);
        out.push('\n');
    }
    out
}

fn read(path: &Path) -> Result<String, LiturgyError> {
    fs::read_to_string(path)
        .map_err(|error| LiturgyError::new(format!("read {}: {error}", path.display())))
}

fn read_views(text: &str) -> Result<BTreeMap<String, BTreeMap<String, bool>>, LiturgyError> {
    let json = parse(text)?;
    let object = json.as_object()?;
    let mut views = BTreeMap::new();
    for (mode, row) in object {
        let mut stages = BTreeMap::new();
        for (stage, value) in row.as_object()? {
            let present = match value {
                Json::Bool(flag) => *flag,
                _ => return Err(LiturgyError::new("view entry is not a boolean")),
            };
            stages.insert(stage.clone(), present);
        }
        views.insert(mode.clone(), stages);
    }
    Ok(views)
}

fn read_oracle(text: &str) -> Result<Oracle, LiturgyError> {
    let mut states = BTreeSet::new();
    let mut edges = BTreeSet::new();
    for (index, line) in text.lines().enumerate() {
        if line.is_empty() {
            continue;
        }
        let cells: Vec<&str> = line.split('\t').collect();
        match cells.first().copied() {
            Some("state") if cells.len() == 2 => {
                states.insert(cells[1].to_string());
            }
            Some("edge") if cells.len() == 4 => {
                edges.insert((
                    cells[1].to_string(),
                    cells[2].to_string(),
                    cells[3].to_string(),
                ));
            }
            _ => {
                return Err(LiturgyError::new(format!(
                    "oracle line {} is not a state or an edge",
                    index + 1
                )));
            }
        }
    }
    Ok(Oracle { states, edges })
}

struct ChoreographyRow {
    name: String,
    interrupt: bool,
}

fn read_choreography(text: &str) -> Result<BTreeMap<String, ChoreographyRow>, LiturgyError> {
    let mut rows = BTreeMap::new();
    for (index, line) in text.lines().enumerate() {
        if line.is_empty() {
            continue;
        }
        let cells: Vec<&str> = line.split('\t').collect();
        if cells.len() != 4 {
            return Err(LiturgyError::new(format!(
                "choreography line {} is short",
                index + 1
            )));
        }
        let interrupt = match cells[3] {
            "1" => true,
            "0" => false,
            _ => {
                return Err(LiturgyError::new(format!(
                    "choreography line {} has a bad interrupt mark",
                    index + 1
                )));
            }
        };
        let id = cells[0].to_string();
        if rows
            .insert(
                id.clone(),
                ChoreographyRow {
                    name: cells[1].to_string(),
                    interrupt,
                },
            )
            .is_some()
        {
            return Err(LiturgyError::new(format!("duplicate choreography {id}")));
        }
    }
    Ok(rows)
}

fn place_parts(key: &str) -> Result<(&str, &str, &str), LiturgyError> {
    let mut parts = key.split('|');
    let stage = parts.next().unwrap_or("");
    let motion = parts.next().unwrap_or("");
    let mode = parts.next().unwrap_or("");
    if stage.is_empty() || motion.is_empty() || mode.is_empty() || parts.next().is_some() {
        return Err(LiturgyError::new(format!("oracle place {key} is short")));
    }
    Ok((stage, motion, mode))
}

fn stage_node(stage: &str, motion: &str) -> String {
    if stage == "done" {
        "#flow.stage.done".to_string()
    } else {
        format!("#flow.stage.{stage}.{motion}")
    }
}

fn mode_node(mode: &str) -> String {
    format!("#flow.mode.{mode}")
}

fn choreography_findings(
    oracle: &Oracle,
    rows: &BTreeMap<String, ChoreographyRow>,
) -> Result<BTreeSet<String>, LiturgyError> {
    let mut findings = BTreeSet::new();
    for (from, event, to) in &oracle.edges {
        let (from_stage, from_motion, from_mode) = place_parts(from)?;
        let (to_stage, to_motion, to_mode) = place_parts(to)?;
        let mut ids = Vec::new();
        let from_stage_id = stage_node(from_stage, from_motion);
        let to_stage_id = stage_node(to_stage, to_motion);
        if from_stage_id != to_stage_id {
            ids.push(format!("{from_stage_id}|{event}|{to_stage_id}"));
        }
        let from_mode_id = mode_node(from_mode);
        let to_mode_id = mode_node(to_mode);
        if from_mode_id != to_mode_id {
            ids.push(format!("{from_mode_id}|{event}|{to_mode_id}"));
        }
        let style = event == "STOP" || event == "RESET";
        for id in ids {
            match rows.get(&id) {
                None => {
                    findings.insert(format!("missing-choreography {id}"));
                }
                Some(row) => {
                    if row.name.is_empty() {
                        findings.insert(format!("unnamed {id}"));
                    }
                    if row.interrupt != style {
                        findings.insert(format!("interrupt {id}"));
                    }
                }
            }
        }
    }
    Ok(findings)
}

impl Machine {
    fn read(text: &str) -> Result<Self, LiturgyError> {
        let json = parse(text)?;
        let object = json.as_object()?;
        let name = object
            .get("id")
            .ok_or_else(|| LiturgyError::new("machine has no id"))?
            .as_str()?;
        let root = format!("#{name}");
        let mut nodes = BTreeMap::new();
        Self::insert(&mut nodes, object, name, root.clone(), None)?;
        Ok(Self { root, nodes })
    }

    fn insert(
        nodes: &mut BTreeMap<String, Node>,
        object: &BTreeMap<String, Json>,
        name: &str,
        id: String,
        parent: Option<String>,
    ) -> Result<(), LiturgyError> {
        let initial = match object.get("initial") {
            Some(value) => Some(value.as_str()?.to_string()),
            None => None,
        };
        let on = match object.get("on") {
            Some(value) => read_on(value)?,
            None => BTreeMap::new(),
        };
        let kind = match object.get("type").and_then(|value| value.as_str().ok()) {
            Some("parallel") => Kind::Parallel,
            _ if object.contains_key("states") => Kind::Compound,
            _ => Kind::Atomic,
        };
        let child_map = match object.get("states") {
            Some(value) => value.as_object()?.clone(),
            None => BTreeMap::new(),
        };
        let children: Vec<String> = child_map
            .keys()
            .map(|child| format!("{id}.{child}"))
            .collect();
        nodes.insert(
            id.clone(),
            Node {
                name: name.to_string(),
                parent,
                initial,
                kind,
                children,
                on,
            },
        );
        for (child_name, child) in child_map {
            let child_object = child.as_object()?;
            Self::insert(
                nodes,
                child_object,
                &child_name,
                format!("{id}.{child_name}"),
                Some(id.clone()),
            )?;
        }
        Ok(())
    }

    fn child_names(&self, id: &str) -> Result<Vec<String>, LiturgyError> {
        let node = self
            .nodes
            .get(id)
            .ok_or_else(|| LiturgyError::new(format!("missing {id}")))?;
        let mut names = Vec::new();
        for child in &node.children {
            names.push(
                self.nodes
                    .get(child)
                    .ok_or_else(|| LiturgyError::new(format!("missing {child}")))?
                    .name
                    .clone(),
            );
        }
        names.sort();
        Ok(names)
    }

    fn has_transition(&self, id: &str) -> bool {
        let Some(node) = self.nodes.get(id) else {
            return false;
        };
        if node.on.values().any(|targets| !targets.is_empty()) {
            return true;
        }
        node.children.iter().any(|child| self.has_transition(child))
    }

    fn walk(&self) -> Result<(Vec<Config>, BTreeSet<Edge>), LiturgyError> {
        let start = self.config_from(self.enter(&self.root)?)?;
        let mut seen = BTreeSet::new();
        let mut configs = Vec::new();
        let mut edges = BTreeSet::new();
        let mut queue = vec![start];
        while let Some(config) = queue.pop() {
            if !seen.insert(config.key.clone()) {
                continue;
            }
            let events = self.events_of(&config);
            configs.push(config.clone());
            for event in events {
                for next in self.step(&config, &event)? {
                    edges.insert((config.key.clone(), event.clone(), next.key.clone()));
                    if !seen.contains(&next.key) {
                        queue.push(next);
                    }
                }
            }
        }
        Ok((configs, edges))
    }

    fn events_of(&self, config: &Config) -> BTreeSet<String> {
        let mut events = BTreeSet::new();
        for atomic in &config.active {
            let mut current = Some(atomic.clone());
            while let Some(id) = current {
                if id == self.root {
                    break;
                }
                if let Some(node) = self.nodes.get(&id) {
                    events.extend(node.on.keys().cloned());
                    current = node.parent.clone();
                } else {
                    break;
                }
            }
        }
        events
    }

    fn step(&self, config: &Config, event: &str) -> Result<Vec<Config>, LiturgyError> {
        let root = self
            .nodes
            .get(&self.root)
            .ok_or_else(|| LiturgyError::new("missing root"))?;
        let mut picks = Vec::new();
        for region in &root.children {
            if let Some((source, targets)) = self.innermost(region, config, event) {
                picks.push((region.clone(), source, targets));
            }
        }
        if picks.is_empty() {
            return Ok(Vec::new());
        }
        if picks.len() != 1 {
            return Err(LiturgyError::new(format!(
                "event {event} is handled by more than one region"
            )));
        }
        let (region, source, targets) = &picks[0];
        let mut next = Vec::new();
        for target in targets {
            next.push(self.apply_target(config, region, source, target)?);
        }
        Ok(next)
    }

    fn innermost(
        &self,
        region: &str,
        config: &Config,
        event: &str,
    ) -> Option<(String, Vec<String>)> {
        let prefix = format!("{region}.");
        let atomic = config
            .active
            .iter()
            .find(|id| id.starts_with(&prefix))?
            .clone();
        let mut current = Some(atomic);
        while let Some(id) = current {
            if let Some(node) = self.nodes.get(&id) {
                if let Some(targets) = node.on.get(event) {
                    return Some((id, targets.clone()));
                }
                if id == region {
                    break;
                }
                current = node.parent.clone();
            } else {
                break;
            }
        }
        None
    }

    fn apply_target(
        &self,
        config: &Config,
        region: &str,
        source: &str,
        target: &str,
    ) -> Result<Config, LiturgyError> {
        let resolved = self.resolve(source, target)?;
        let entered = self.enter(&resolved)?;
        let inside = resolved == region || resolved.starts_with(&format!("{region}."));
        if !inside {
            return self.config_from(entered);
        }
        let prefix = format!("{region}.");
        let mut active = config.active.clone();
        active.retain(|id| !id.starts_with(&prefix));
        active.extend(entered);
        self.config_from(active)
    }

    fn resolve(&self, source: &str, target: &str) -> Result<String, LiturgyError> {
        if let Some(rest) = target.strip_prefix('#') {
            let id = format!("#{rest}");
            if self.nodes.contains_key(&id) {
                return Ok(id);
            }
            return Err(LiturgyError::new(format!("unknown target {target}")));
        }
        if let Some(parent) = self.nodes.get(source).and_then(|node| node.parent.clone()) {
            let sibling = format!("{parent}.{target}");
            if self.nodes.contains_key(&sibling) {
                return Ok(sibling);
            }
        }
        let child = format!("{source}.{target}");
        if self.nodes.contains_key(&child) {
            return Ok(child);
        }
        Err(LiturgyError::new(format!("unknown target {target}")))
    }

    fn enter(&self, id: &str) -> Result<BTreeSet<String>, LiturgyError> {
        let node = self
            .nodes
            .get(id)
            .ok_or_else(|| LiturgyError::new(format!("missing {id}")))?;
        match node.kind {
            Kind::Atomic => Ok(BTreeSet::from([id.to_string()])),
            Kind::Compound => {
                let initial = node
                    .initial
                    .clone()
                    .ok_or_else(|| LiturgyError::new(format!("{id} has no initial")))?;
                self.enter(&format!("{id}.{initial}"))
            }
            Kind::Parallel => {
                let mut active = BTreeSet::new();
                for child in &node.children {
                    active.extend(self.enter(child)?);
                }
                Ok(active)
            }
        }
    }

    fn config_from(&self, active: BTreeSet<String>) -> Result<Config, LiturgyError> {
        let stage_prefix = format!("{}.stage.", self.root);
        let mode_prefix = format!("{}.mode.", self.root);
        let stage_id = active
            .iter()
            .find(|id| id.starts_with(&stage_prefix))
            .cloned()
            .ok_or_else(|| LiturgyError::new("configuration has no stage"))?;
        let mode_id = active
            .iter()
            .find(|id| id.starts_with(&mode_prefix))
            .cloned()
            .ok_or_else(|| LiturgyError::new("configuration has no mode"))?;
        let stage_node = self
            .nodes
            .get(&stage_id)
            .ok_or_else(|| LiturgyError::new("missing stage atomic"))?;
        let (stage, motion) = if stage_node.name == "live" || stage_node.name == "paused" {
            let parent_id = stage_node
                .parent
                .clone()
                .ok_or_else(|| LiturgyError::new("motion state has no parent"))?;
            let parent = self
                .nodes
                .get(&parent_id)
                .ok_or_else(|| LiturgyError::new("missing motion parent"))?;
            (parent.name.clone(), stage_node.name.clone())
        } else {
            (stage_node.name.clone(), "live".to_string())
        };
        let mode = self
            .nodes
            .get(&mode_id)
            .ok_or_else(|| LiturgyError::new("missing mode atomic"))?
            .name
            .clone();
        Ok(Config {
            key: format!("{stage}|{motion}|{mode}"),
            active,
        })
    }
}

fn read_on(value: &Json) -> Result<BTreeMap<String, Vec<String>>, LiturgyError> {
    let mut on = BTreeMap::new();
    for (event, target) in value.as_object()? {
        on.insert(event.clone(), targets(target)?);
    }
    Ok(on)
}

fn targets(value: &Json) -> Result<Vec<String>, LiturgyError> {
    match value {
        Json::Array(items) => {
            let mut out = Vec::new();
            for item in items {
                out.push(one_target(item)?);
            }
            Ok(out)
        }
        other => Ok(vec![one_target(other)?]),
    }
}

fn one_target(value: &Json) -> Result<String, LiturgyError> {
    let target = value
        .as_object()?
        .get("target")
        .ok_or_else(|| LiturgyError::new("transition has no target"))?;
    Ok(target.as_str()?.to_string())
}

#[cfg(test)]
mod tests {
    use super::check_flow;
    use crate::json::Json;
    use crate::json::parse;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{Duration, Instant};

    fn fixtures() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("fixtures")
    }

    fn read(path: &std::path::Path) -> String {
        fs::read_to_string(path).unwrap_or_else(|error| panic!("read {}: {error}", path.display()))
    }

    fn report(dir: &str) -> super::FlowReport {
        let root = fixtures();
        let machine_path = root.join(dir).join("machine.json");
        let views_path = root.join(dir).join("views.json");
        let machine = if machine_path.exists() {
            read(&machine_path)
        } else {
            read(&root.join("main/machine.json"))
        };
        let views = if views_path.exists() {
            read(&views_path)
        } else {
            read(&root.join("main/views.json"))
        };
        let oracle = read(&root.join("main/oracle.tsv"));
        let choreography = read(&root.join("main/choreography.tsv"));
        check_flow(&machine, &views, &oracle, &choreography).expect(dir)
    }

    #[test]
    fn json_reads_the_scalar_forms() {
        let value = parse(r#"{"n":1,"ok":true,"z":null,"a":[false,"\u0041"]}"#).expect("json");
        let object = value.as_object().expect("object");
        assert_eq!(object.get("n"), Some(&Json::Number("1".to_string())));
        assert_eq!(object.get("ok"), Some(&Json::Bool(true)));
        assert_eq!(object.get("z"), Some(&Json::Null));
        assert_eq!(
            object.get("a"),
            Some(&Json::Array(vec![
                Json::Bool(false),
                Json::String("A".to_string())
            ]))
        );
    }

    #[test]
    fn c1_parity_matches_the_xstate_graph() {
        let report = report("main");
        assert_eq!(report.states, 18);
        assert_eq!(report.transitions, 60);
        assert_eq!(report.diffs, 0);
    }

    #[test]
    fn c2_every_mode_and_stage_has_a_view() {
        let report = report("main");
        assert_eq!(report.views, 10);
        assert_eq!(report.missing_views, 0);
        assert!(
            report
                .findings
                .iter()
                .all(|finding| !finding.starts_with("missing-view"))
        );
    }

    #[test]
    fn c3_ten_runs_are_byte_identical() {
        let first = report("main").body;
        for _ in 0..9 {
            assert_eq!(report("main").body, first);
        }
    }

    #[test]
    fn c4_each_mutation_is_flagged() {
        let cases = [
            ("drop-transition", "missing-transition"),
            ("unreachable-state", "unreachable-state"),
            ("missing-view", "missing-view"),
            ("duplicate-event", "duplicate-event"),
            ("dead-end", "dead-end"),
            ("wrong-target", "wrong-target"),
        ];
        for (dir, code) in cases {
            let findings = report(dir).findings;
            assert!(
                findings.iter().any(|finding| finding.starts_with(code)),
                "{dir} findings {findings:?}"
            );
        }
    }

    #[test]
    fn c5_unmodified_main_has_no_findings() {
        let report = report("main");
        assert_eq!(report.diffs, 0);
        assert!(report.findings.is_empty(), "{:?}", report.findings);
    }

    #[test]
    fn c6_check_finishes_within_one_second() {
        let started = Instant::now();
        let first = report("main").body;
        for _ in 0..9 {
            assert_eq!(report("main").body, first);
        }
        assert!(started.elapsed() < Duration::from_secs(1));
    }

    #[test]
    fn json_duplicate_keys_are_rejected() {
        let value = parse(r#"{"a":1,"a":2}"#);
        assert!(value.is_err(), "duplicate keys were accepted");
    }

    #[test]
    fn json_depth_over_the_limit_returns_an_error() {
        let depth = 128;
        let mut text = String::new();
        for _ in 0..depth {
            text.push_str("{\"a\":");
        }
        text.push('1');
        for _ in 0..depth {
            text.push('}');
        }
        let value = parse(&text);
        assert!(value.is_err(), "depth {depth} parsed with no limit");
    }

    #[test]
    fn json_depth_limit_is_exactly_64() {
        let nested = |depth: usize| {
            let mut text = String::new();
            for _ in 0..depth {
                text.push_str("{\"a\":");
            }
            text.push('1');
            for _ in 0..depth {
                text.push('}');
            }
            text
        };
        assert!(parse(&nested(64)).is_ok(), "depth 64 was rejected");
        assert!(parse(&nested(65)).is_err(), "depth 65 was accepted");
    }

    #[test]
    fn json_large_string_stays_quick() {
        let size = 1_000_000;
        let mut text = String::with_capacity(size + 2);
        text.push('"');
        for _ in 0..size {
            text.push('x');
        }
        text.push('"');
        let started = Instant::now();
        let value = parse(&text).expect("json");
        let elapsed = started.elapsed();
        let count = match value {
            Json::String(body) => body.chars().count(),
            _ => panic!("expected a string"),
        };
        assert_eq!(count, size);
        assert!(
            elapsed < Duration::from_secs(1),
            "parse of {size} chars took {elapsed:?}"
        );
    }

    #[test]
    fn json_surrogate_pair_is_one_character() {
        let value = parse(r#""\uD834\uDD1E""#);
        match value {
            Ok(Json::String(text)) => assert_eq!(text, "\u{1D11E}"),
            Ok(_) => panic!("expected a string"),
            Err(_) => panic!("valid surrogate pair was rejected"),
        }
    }

    #[test]
    fn json_lone_surrogate_is_rejected() {
        assert!(
            parse(r#""\uD834""#).is_err(),
            "lone high surrogate was accepted"
        );
        assert!(
            parse(r#""\uDD1E""#).is_err(),
            "lone low surrogate was accepted"
        );
        assert!(
            parse(r#""\uD834\uD834""#).is_err(),
            "two high surrogates were accepted"
        );
        assert!(
            parse(r#""\uDD1E\uD834""#).is_err(),
            "mis-ordered surrogates were accepted"
        );
    }

    #[test]
    fn json_duplicate_key_error_names_the_key() {
        let error = parse(r#"{"a":1,"a":2}"#).expect_err("duplicate");
        assert_eq!(error.to_string(), "duplicate key a");
    }

    fn map_row(text: &str, marker: &str, edit: impl Fn(&mut Vec<String>)) -> String {
        let mut lines: Vec<String> = text.lines().map(ToString::to_string).collect();
        let index = lines
            .iter()
            .position(|line| line.contains(marker))
            .expect(marker);
        let mut cells: Vec<String> = lines[index].split('\t').map(ToString::to_string).collect();
        edit(&mut cells);
        lines[index] = cells.join("\t");
        format!("{}\n", lines.join("\n"))
    }

    #[test]
    fn choreography_each_mutation_is_flagged() {
        let root = fixtures();
        let machine = read(&root.join("main/machine.json"));
        let views = read(&root.join("main/views.json"));
        let oracle = read(&root.join("main/oracle.tsv"));
        let choreography = read(&root.join("main/choreography.tsv"));
        let dropped = {
            let mut lines: Vec<&str> = choreography.lines().collect();
            let index = lines
                .iter()
                .position(|line| line.contains("|STOP|"))
                .expect("stop");
            lines.remove(index);
            format!("{}\n", lines.join("\n"))
        };
        let cases = [
            (
                map_row(&choreography, "|STOP|", |cells| cells[1].clear()),
                "unnamed",
            ),
            (dropped, "missing-choreography"),
            (
                map_row(&choreography, "|STOP|", |cells| {
                    cells[3] = if cells[3] == "1" {
                        "0".to_string()
                    } else {
                        "1".to_string()
                    };
                }),
                "interrupt",
            ),
        ];
        for (body, code) in cases {
            let findings = check_flow(&machine, &views, &oracle, &body)
                .expect(code)
                .findings;
            assert!(
                findings.iter().any(|finding| finding.starts_with(code)),
                "{code} findings {findings:?}"
            );
        }
    }
}
