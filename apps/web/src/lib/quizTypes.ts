export type QuizOptionLetter = "A" | "B" | "C" | "D";

export interface QuizSubregionDef {
  id: string;
  name_uz: string;
  count: number;
  bbox: [number, number, number, number];
}

export interface QuizRegionDef {
  id: string;
  name_uz: string;
  description_uz: string;
  icon: string;
  geojson_url: string;
  question_presets: number[];
  count: number;
  bbox: [number, number, number, number];
  subregions: QuizSubregionDef[];
}

export interface QuizItemMeta {
  id: string;
  name_uz: string;
  reveal_name_uz?: string;
  capital_uz: string;
  hint_uz: string;
  region: string;
  subregion: string;
  lng: number;
  lat: number;
  is_small: boolean;
  area_sq_km?: number;
  bbox: [number, number, number, number];
  distractor_ids?: string[];
}

export interface QuizCatalog {
  regions: QuizRegionDef[];
  items: QuizItemMeta[];
}

export interface QuizRecordEntry {
  best_score: number;
  best_player_name: string;
  updated_at: string;
}

export interface QuizMarker {
  letter: QuizOptionLetter;
  lng: number;
  lat: number;
  item_id?: string;
  name_uz?: string;
}

export interface KahootPlayerSummary {
  player_id: string;
  name: string;
  connected: boolean;
}

export interface KahootRankEntry {
  rank: number;
  player_id: string;
  name: string;
  score: number;
  streak: number;
  correct_count: number;
  connected: boolean;
}

export interface KahootHostState {
  type: "state";
  phase: "lobby" | "question" | "reveal" | "leaderboard" | "podium";
  pin: string;
  locked?: boolean;
  region?: { id: string; name_uz: string; geojson_url: string };
  subregion?: QuizSubregionDef;
  question_count?: number;
  time_limit?: number;
  players?: KahootPlayerSummary[];
  question_index?: number;
  total_questions?: number;
  remaining_seconds?: number;
  answered_count?: number;
  total_players?: number;
  question?: {
    id: string;
    name_uz: string;
    capital_uz: string;
    hint_uz: string;
    bbox?: [number, number, number, number];
  };
  markers?: QuizMarker[];
  correct_letter?: QuizOptionLetter;
  correct_item_id?: string;
  correct_name_uz?: string;
  capital_uz?: string;
  distribution?: Record<string, number>;
  leaderboard?: KahootRankEntry[];
}

export interface KahootPlayerState {
  type: "state";
  phase: "lobby" | "question" | "reveal" | "leaderboard" | "podium";
  pin: string;
  player_id?: string;
  name?: string;
  region_name_uz?: string;
  region?: { id: string; name_uz: string; geojson_url: string };
  subregion?: QuizSubregionDef;
  question_index?: number;
  total_questions?: number;
  time_limit?: number;
  remaining_seconds?: number;
  question?: {
    name_uz: string;
    capital_uz: string;
    hint_uz: string;
    bbox?: [number, number, number, number];
  };
  markers?: QuizMarker[];
  options?: QuizOptionLetter[];
  submitted_choice?: QuizOptionLetter | null;
  correct_letter?: QuizOptionLetter;
  correct_item_id?: string;
  correct_name_uz?: string;
  capital_uz?: string;
  bbox?: [number, number, number, number];
  your_choice?: QuizOptionLetter | null;
  is_correct?: boolean;
  gained?: number;
  score?: number;
  streak?: number;
  correct_count?: number;
  rank?: number;
  total_players?: number;
  top3?: KahootRankEntry[];
}

export const OPTION_STYLE: Record<
  QuizOptionLetter,
  { symbol: string; bg: string; border: string; hover: string; hex: string }
> = {
  A: {
    symbol: "▲",
    bg: "bg-red-600",
    border: "border-red-400",
    hover: "hover:bg-red-500",
    hex: "#dc2626",
  },
  B: {
    symbol: "◆",
    bg: "bg-blue-600",
    border: "border-blue-400",
    hover: "hover:bg-blue-500",
    hex: "#2563eb",
  },
  C: {
    symbol: "●",
    bg: "bg-amber-500",
    border: "border-amber-300",
    hover: "hover:bg-amber-400",
    hex: "#eab308",
  },
  D: {
    symbol: "■",
    bg: "bg-emerald-600",
    border: "border-emerald-400",
    hover: "hover:bg-emerald-500",
    hex: "#16a34a",
  },
};

export type AssignmentAnswerMode = "markers" | "map_click";
export type AssignmentAttemptStatus = "in_progress" | "paused" | "completed";
export type AssignmentCompletionReason =
  | ""
  | "completed"
  | "early_exit"
  | "abandoned"
  | "expired"
  | "closed"
  | "teacher_closed";

export interface QuizAssignmentSummary {
  id: string;
  code: string;
  creator_user_id: string;
  title: string;
  region_id: string;
  region_name_uz: string;
  subregion_id: string;
  subregion_name_uz: string;
  geojson_url: string;
  bbox: [number, number, number, number];
  answer_mode: AssignmentAnswerMode;
  question_count: number;
  effective_question_count?: number;
  time_limit: number;
  max_attempts: number;
  deadline_at: string | null;
  is_closed: boolean;
  is_expired: boolean;
  created_at: string;
  attempt_count: number;
  completed_count: number;
  avg_accuracy: number;
}

export interface QuizAssignmentAnswerDetail {
  index: number;
  target_id: string;
  target_name_uz: string;
  is_correct: boolean;
  gained: number;
  choice?: string | null;
  picked_item_id?: string | null;
  picked_name_uz?: string | null;
}

export interface QuizAssignmentQuestionResponse {
  attempt_id: string;
  student_name: string;
  student_class: string;
  is_correct: boolean;
  gained: number;
  choice?: string | null;
  picked_name_uz?: string | null;
}

export interface QuizAssignmentQuestionStat {
  target_id: string;
  target_name_uz: string;
  capital_uz: string;
  total_answered: number;
  correct_count: number;
  wrong_count: number;
  accuracy: number;
  common_mistakes: { name_uz: string; count: number }[];
  responses: QuizAssignmentQuestionResponse[];
}

export interface QuizAssignmentAttemptRow {
  rank: number;
  attempt_id: string;
  student_name: string;
  student_class: string;
  score: number;
  correct_count: number;
  answered_count: number;
  total_questions: number;
  accuracy: number;
  best_streak: number;
  status: AssignmentAttemptStatus;
  completion_reason: AssignmentCompletionReason;
  last_activity_at?: string;
  started_at: string;
  completed_at: string | null;
  answers?: QuizAssignmentAnswerDetail[];
}

export interface PublicAssignmentInfo {
  code: string;
  title: string;
  region_id: string;
  region_name_uz: string;
  subregion_id: string;
  subregion_name_uz: string;
  geojson_url: string;
  bbox: [number, number, number, number];
  answer_mode: AssignmentAnswerMode;
  question_count: number;
  time_limit: number;
  max_attempts: number;
  deadline_at: string | null;
  is_closed: boolean;
  is_expired: boolean;
  completed_count: number;
}

export interface AssignmentQuestionPayload {
  index: number;
  name_uz: string;
  capital_uz: string;
  hint_uz: string;
  bbox?: [number, number, number, number];
  markers?: QuizMarker[];
  options?: QuizOptionLetter[];
  candidate_ids?: string[];
}

export interface AssignmentAnswerFeedback {
  is_correct: boolean;
  gained: number;
  correct_item_id: string;
  correct_name_uz: string;
  capital_uz: string;
  correct_letter?: QuizOptionLetter | null;
  picked_item_id?: string | null;
}

export interface AssignmentAttemptState {
  attempt_id: string;
  status: AssignmentAttemptStatus;
  completion_reason: AssignmentCompletionReason;
  student_name: string;
  student_class: string;
  current_index: number;
  answered_count: number;
  total_questions: number;
  score: number;
  correct_count: number;
  accuracy: number;
  streak: number;
  best_streak: number;
  remaining_seconds?: number;
  assignment: {
    code: string;
    title: string;
    region_id: string;
    region_name_uz: string;
    subregion_id: string;
    subregion_name_uz: string;
    geojson_url: string;
    bbox: [number, number, number, number];
    answer_mode: AssignmentAnswerMode;
    time_limit: number;
    max_attempts: number;
    deadline_at: string | null;
  };
  question?: AssignmentQuestionPayload;
  rank?: number;
  total_completed?: number;
  leaderboard?: QuizAssignmentAttemptRow[];
  feedback?: AssignmentAnswerFeedback;
}
