import type { AppType } from "@p10ns11y/sdk";

export const BOILERPLATE_IDS = ["host", "records"] as const;

export type BoilerplateId = (typeof BOILERPLATE_IDS)[number];

export type Boilerplate = {
  id: BoilerplateId;
  name: string;
  type: AppType;
  idea: string;
  line: string;
};

export const BOILERPLATES: Boilerplate[] = [
  {
    id: "host",
    name: "Static host",
    type: "website",
    idea: "Static host serves studio pages from a photo bucket and a visit form.",
    line: "Pages, a bucket, and mail",
  },
  {
    id: "records",
    name: "Records service",
    type: "webApp",
    idea: "Records service is an API, a record store, and a session for the team.",
    line: "API, store, session",
  },
];
