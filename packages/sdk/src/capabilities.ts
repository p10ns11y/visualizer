import type { DeviceRole } from "./surfaces";

export type SurfaceProfile = "desktop" | "tablet" | "mobile";

export type SurfaceCapabilities = {
  profile: SurfaceProfile;
  canEnterWorkspace: boolean;
  canStartNewSession: boolean;
  showLatestSessionOnly: boolean;
  penFirstCanvas: boolean;
  showAgentTelemetry: boolean;
  showWorkedExamples: boolean;
  showTemplates: boolean;
  showProductFlow: boolean;
  showFeatureFloats: boolean;
  showHarnessLaunch: boolean;
};

export const DESKTOP_MIN_WIDTH = 768;

export const SURFACE_CAPABILITIES: Record<SurfaceProfile, SurfaceCapabilities> = {
  desktop: {
    profile: "desktop",
    canEnterWorkspace: true,
    canStartNewSession: true,
    showLatestSessionOnly: false,
    penFirstCanvas: false,
    showAgentTelemetry: true,
    showWorkedExamples: true,
    showTemplates: true,
    showProductFlow: true,
    showFeatureFloats: true,
    showHarnessLaunch: true,
  },
  tablet: {
    profile: "tablet",
    canEnterWorkspace: true,
    canStartNewSession: true,
    showLatestSessionOnly: false,
    penFirstCanvas: true,
    showAgentTelemetry: false,
    showWorkedExamples: true,
    showTemplates: true,
    showProductFlow: true,
    showFeatureFloats: false,
    showHarnessLaunch: true,
  },
  mobile: {
    profile: "mobile",
    canEnterWorkspace: false,
    canStartNewSession: false,
    showLatestSessionOnly: true,
    penFirstCanvas: false,
    showAgentTelemetry: false,
    showWorkedExamples: false,
    showTemplates: false,
    showProductFlow: false,
    showFeatureFloats: false,
    showHarnessLaunch: false,
  },
};

export function resolveSurfaceProfile(input: { role: DeviceRole; width?: number }): SurfaceProfile {
  if (input.role === "mobile") return "mobile";
  if (typeof input.width === "number" && input.width < DESKTOP_MIN_WIDTH) return "mobile";
  if (input.role === "tablet") return "tablet";
  return "desktop";
}

export function capabilitiesFor(input: DeviceRole | { role: DeviceRole; width?: number }): SurfaceCapabilities {
  const profile = typeof input === "string" ? resolveSurfaceProfile({ role: input }) : resolveSurfaceProfile(input);
  return SURFACE_CAPABILITIES[profile];
}
