use std::collections::BTreeMap;
use std::collections::btree_map::Entry;

use crate::LiturgyError;

const JSON_MAX_DEPTH: usize = 64;

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Json {
    Null,
    Bool(bool),
    Number(String),
    String(String),
    Array(Vec<Json>),
    Object(BTreeMap<String, Json>),
}

impl Json {
    pub(crate) fn as_object(&self) -> Result<&BTreeMap<String, Json>, LiturgyError> {
        match self {
            Self::Object(map) => Ok(map),
            _ => Err(LiturgyError::new("expected an object")),
        }
    }

    pub(crate) fn as_str(&self) -> Result<&str, LiturgyError> {
        match self {
            Self::String(text) => Ok(text),
            _ => Err(LiturgyError::new("expected a string")),
        }
    }
}

struct Parser<'a> {
    text: &'a str,
    index: usize,
}

pub(crate) fn parse(text: &str) -> Result<Json, LiturgyError> {
    let mut parser = Parser { text, index: 0 };
    parser.skip();
    let value = parser.value(0)?;
    parser.skip();
    if parser.index != parser.text.len() {
        return Err(LiturgyError::new("trailing json"));
    }
    Ok(value)
}

impl<'a> Parser<'a> {
    fn skip(&mut self) {
        while let Some(ch) = self.peek() {
            if ch == ' ' || ch == '\n' || ch == '\r' || ch == '\t' {
                self.bump();
            } else {
                break;
            }
        }
    }

    fn peek(&self) -> Option<char> {
        self.text[self.index..].chars().next()
    }

    fn bump(&mut self) -> Option<char> {
        let ch = self.peek()?;
        self.index += ch.len_utf8();
        Some(ch)
    }

    fn value(&mut self, depth: usize) -> Result<Json, LiturgyError> {
        if depth > JSON_MAX_DEPTH {
            return Err(LiturgyError::new("json nesting is too deep"));
        }
        self.skip();
        match self.peek() {
            Some('{') => self.object(depth),
            Some('[') => self.array(depth),
            Some('"') => Ok(Json::String(self.string()?)),
            Some('t') => self.literal("true", Json::Bool(true)),
            Some('f') => self.literal("false", Json::Bool(false)),
            Some('n') => self.literal("null", Json::Null),
            Some('-') | Some('0'..='9') => self.number(),
            _ => Err(LiturgyError::new("invalid json")),
        }
    }

    fn literal(&mut self, word: &str, value: Json) -> Result<Json, LiturgyError> {
        for expected in word.chars() {
            if self.bump() != Some(expected) {
                return Err(LiturgyError::new("invalid json literal"));
            }
        }
        Ok(value)
    }

    fn number(&mut self) -> Result<Json, LiturgyError> {
        let start = self.index;
        if self.peek() == Some('-') {
            self.bump();
        }
        if self.peek() == Some('0') {
            self.bump();
        } else if matches!(self.peek(), Some('1'..='9')) {
            while matches!(self.peek(), Some('0'..='9')) {
                self.bump();
            }
        } else {
            return Err(LiturgyError::new("invalid json number"));
        }
        if self.peek() == Some('.') {
            self.bump();
            if !matches!(self.peek(), Some('0'..='9')) {
                return Err(LiturgyError::new("invalid json number"));
            }
            while matches!(self.peek(), Some('0'..='9')) {
                self.bump();
            }
        }
        if matches!(self.peek(), Some('e' | 'E')) {
            self.bump();
            if matches!(self.peek(), Some('+' | '-')) {
                self.bump();
            }
            if !matches!(self.peek(), Some('0'..='9')) {
                return Err(LiturgyError::new("invalid json number"));
            }
            while matches!(self.peek(), Some('0'..='9')) {
                self.bump();
            }
        }
        Ok(Json::Number(self.text[start..self.index].to_string()))
    }

    fn object(&mut self, depth: usize) -> Result<Json, LiturgyError> {
        self.bump();
        let mut map = BTreeMap::new();
        loop {
            self.skip();
            if self.peek() == Some('}') {
                self.bump();
                break;
            }
            if !map.is_empty() {
                if self.bump() != Some(',') {
                    return Err(LiturgyError::new("expected a comma"));
                }
                self.skip();
            }
            if self.peek() != Some('"') {
                return Err(LiturgyError::new("expected an object key"));
            }
            let key = self.string()?;
            self.skip();
            if self.bump() != Some(':') {
                return Err(LiturgyError::new("expected a colon"));
            }
            let value = self.value(depth + 1)?;
            match map.entry(key) {
                Entry::Vacant(slot) => {
                    slot.insert(value);
                }
                Entry::Occupied(occupied) => {
                    return Err(LiturgyError::new(format!(
                        "duplicate key {}",
                        occupied.key()
                    )));
                }
            }
        }
        Ok(Json::Object(map))
    }

    fn array(&mut self, depth: usize) -> Result<Json, LiturgyError> {
        self.bump();
        let mut items = Vec::new();
        loop {
            self.skip();
            if self.peek() == Some(']') {
                self.bump();
                break;
            }
            if !items.is_empty() {
                if self.bump() != Some(',') {
                    return Err(LiturgyError::new("expected a comma"));
                }
                self.skip();
            }
            items.push(self.value(depth + 1)?);
        }
        Ok(Json::Array(items))
    }

    fn string(&mut self) -> Result<String, LiturgyError> {
        if self.bump() != Some('"') {
            return Err(LiturgyError::new("expected a string"));
        }
        let mut out = String::new();
        loop {
            match self.bump() {
                Some('"') => return Ok(out),
                Some('\\') => {
                    let escaped = self.bump();
                    match escaped {
                        Some('"') => out.push('"'),
                        Some('\\') => out.push('\\'),
                        Some('/') => out.push('/'),
                        Some('b') => out.push('\u{0008}'),
                        Some('f') => out.push('\u{000c}'),
                        Some('n') => out.push('\n'),
                        Some('r') => out.push('\r'),
                        Some('t') => out.push('\t'),
                        Some('u') => out.push(self.hex_char()?),
                        _ => return Err(LiturgyError::new("invalid json escape")),
                    }
                }
                Some(ch) => out.push(ch),
                None => return Err(LiturgyError::new("unterminated string")),
            }
        }
    }

    fn hex_char(&mut self) -> Result<char, LiturgyError> {
        let unit = self.hex_unit()?;
        if let Some(ch) = char::from_u32(unit) {
            return Ok(ch);
        }
        if !(0xD800..=0xDBFF).contains(&unit) {
            return Err(LiturgyError::new("invalid unicode scalar"));
        }
        if self.bump() != Some('\\') || self.bump() != Some('u') {
            return Err(LiturgyError::new("invalid unicode scalar"));
        }
        let low = self.hex_unit()?;
        if !(0xDC00..=0xDFFF).contains(&low) {
            return Err(LiturgyError::new("invalid unicode scalar"));
        }
        let scalar = 0x10000 + (((unit - 0xD800) << 10) | (low - 0xDC00));
        char::from_u32(scalar).ok_or_else(|| LiturgyError::new("invalid unicode scalar"))
    }

    fn hex_unit(&mut self) -> Result<u32, LiturgyError> {
        let mut code = 0u32;
        for _ in 0..4 {
            let ch = self
                .bump()
                .ok_or_else(|| LiturgyError::new("short unicode escape"))?;
            let digit = ch
                .to_digit(16)
                .ok_or_else(|| LiturgyError::new("invalid unicode escape"))?;
            code = (code << 4) | digit;
        }
        Ok(code)
    }
}
