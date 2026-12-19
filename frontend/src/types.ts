export type Status = "New" | "Open" | "Waiting on customer" | "Solved";
export type Priority = "Low" | "Normal" | "High" | "Urgent";

export type SlaState = "on_track" | "due_soon" | "breached" | "met" | "missed";

export interface SlaClock {
  target_seconds: number;
  due_at: string;
  stopped_at: string | null;
  /** Seconds until the target; negative once past it. Frozen when the clock has stopped. */
  seconds_left: number;
  state: SlaState;
}

export interface Sla {
  first_reply: SlaClock;
  solve: SlaClock;
  breached: boolean;
  due_soon: boolean;
}

export interface Rating {
  score: number;
  comment: string | null;
  created_at: string;
}

export interface Satisfaction {
  ticket_id: number;
  subject: string;
  customer: string;
  organization: string;
  status: Status;
  can_rate: boolean;
  rating: Rating | null;
  path: string;
}

export interface Ticket {
  id: number;
  subject: string;
  priority: Priority;
  status: Status;
  customer: { id: number; name: string };
  organization: { id: number; name: string };
  assignee: { id: number; name: string } | null;
  created_at: string;
  first_answered_at: string | null;
  solved_at: string | null;
  sla: Sla;
  rating: Rating | null;
}

export interface TicketPage {
  items: Ticket[];
  total: number;
  page: number;
  page_size: number;
}

export interface Meta {
  statuses: Status[];
  priorities: Priority[];
  agents: { id: number; name: string }[];
  organizations: { id: number; name: string; industry: string }[];
  contacts: { id: number; name: string; job_title: string; organization_id: number; organization: string }[];
}

export type SortKey = "id" | "subject" | "customer" | "organization" | "priority" | "status" | "assignee" | "created_at" | "rating";

export interface NewTicketInput {
  subject: string;
  contact_id: number;
  priority: Priority;
  assignee_id: number | null;
  message: string;
}
