export type Status = "New" | "Open" | "Waiting on customer" | "Solved";
export type Priority = "Low" | "Normal" | "High" | "Urgent";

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

export interface ArticleSummary {
  id: number;
  title: string;
  category: string;
  snippet: string;
  updated_at: string;
  ticket_count: number;
}

export interface ArticleList {
  items: ArticleSummary[];
  total: number;
  categories: string[];
}

export interface Article extends ArticleSummary {
  body: string;
  created_at: string;
  tickets: { id: number; subject: string; status: Status; priority: Priority; customer: string; organization: string }[];
}

export interface ArticleInput {
  title: string;
  category: string;
  body: string;
}

export type MessageKind = "customer" | "reply" | "note";

export interface TimelineMessage {
  type: "message";
  id: number;
  kind: MessageKind;
  author: string;
  body: string;
  created_at: string;
}

export interface TimelineEvent {
  type: "event";
  id: number;
  field: "status" | "priority" | "assignee";
  old_value: string | null;
  new_value: string | null;
  actor: string;
  created_at: string;
}

export type TimelineItem = TimelineMessage | TimelineEvent;

export interface TicketDetail extends Ticket {
  timeline: TimelineItem[];
}

export interface TicketChanges {
  status?: Status;
  priority?: Priority;
  assignee_id?: number | null;
}
