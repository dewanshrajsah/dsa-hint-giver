export const MAX_LEVEL = 7;

export type HintLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface ProblemPayload {
  platform: string;
  url: string;
  title: string;
  statement: string;
  constraints: string | null;
  examples: string | null;
}

export interface HintRequestPayload {
  problem: ProblemPayload;
  level: number;
  previousHints: string[];
  userCode: string | null;
}

export interface HintApiRequest extends HintRequestPayload {
  clientId: string;
}

export interface HintApiResponse {
  hint: string;
  level: number;
  maxLevel: number;
  cached: boolean;
  flagged: boolean;
}

export interface HealthApiResponse {
  status: string;
  provider: string;
}

export type ExtensionMessage =
  | { type: "GET_HINT"; payload: HintRequestPayload }
  | { type: "CHECK_HEALTH" }
  | { type: "DISABLE_SITE"; origin: string }
  | { type: "TOGGLE_BAR" }
  | { type: "OPEN_OPTIONS" };

export type GetHintResponse =
  | {
      ok: true;
      hint: string;
      level: number;
      maxLevel: number;
      cached: boolean;
      flagged: boolean;
    }
  | {
      ok: false;
      error: string;
      code: number;
      errorCode?: string;
    };

export type CheckHealthResponse =
  | { ok: true; status: string; provider: string }
  | { ok: false; error: string };

export type DisableSiteResponse =
  | { ok: true }
  | { ok: false; error: string };

export interface StoredSettings {
  clientId: string;
  backendUrl: string;
  sendUserCode: boolean;
  enabledOrigins: string[];
}
