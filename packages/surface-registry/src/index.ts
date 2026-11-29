import "./tokens.css";
import "./feel.css";
import { Button, Card, Column, Text, TextField } from "./components";
import { defineRegistry } from "./registry";

export { names, type Name } from "./names";
export { assertRegistry } from "./assert";
export { defineRegistry, lookup, type Lookup, type Registry } from "./registry";

export const registry = defineRegistry({
  Text,
  Button,
  Card,
  TextField,
  Column,
});
