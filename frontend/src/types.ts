export type Status = "New" | "Open" | "Waiting on customer" | "Solved";
export type Priority = "Low" | "Normal" | "High" | "Urgent";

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

export type SortKey = "id" | "subject" | "customer" | "organization" | "priority" | "status" | "assignee" | "created_at";

export interface NewTicketInput {
  subject: string;
  contact_id: number;
  priority: Priority;
  assignee_id: number | null;
  message: string;
}

export interface DashboardData {
  generated_at: string;
  totals: {
    tickets: number;
    open: number;
    median_first_reply_hours: number | null;
    median_solve_hours: number | null;
    breached_tickets: number;
    satisfaction: number | null;
    ratings: number;
  };
  weekly: { week: string; created: number; solved: number; satisfaction: number | null; ratings: number }[];
  by_priority: {
    priority: string;
    median_first_reply_hours: number | null;
    median_solve_hours: number | null;
    target_first_reply_hours: number;
    target_solve_hours: number;
    breached_first_reply: number;
    breached_solve: number;
  }[];
}
