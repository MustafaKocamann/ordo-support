import type {
  Article,
  ArticleInput,
  ArticleList,
  ArticleSummary,
  DashboardData,
  MessageKind,
  Meta,
  NewTicketInput,
  Satisfaction,
  Ticket,
  TicketChanges,
  TicketDetail,
  TicketPage,
} from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail) && body.detail[0]?.msg) detail = body.detail[0].msg;
    } catch {
      /* keep the generic message */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const getMeta = () => request<Meta>("/api/meta");

export function getTickets(params: URLSearchParams) {
  return request<TicketPage>(`/api/tickets?${params.toString()}`);
}

export const createTicket = (input: NewTicketInput) =>
  request<Ticket>("/api/tickets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

export const getDashboard = () => request<DashboardData>("/api/dashboard");

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const getArticles = (params: URLSearchParams) => request<ArticleList>(`/api/articles?${params.toString()}`);
export const getArticle = (id: number | string) => request<Article>(`/api/articles/${id}`);
export const createArticle = (input: ArticleInput) => request<Article>("/api/articles", json("POST", input));
export const updateArticle = (id: number, input: ArticleInput) => request<Article>(`/api/articles/${id}`, json("PUT", input));

export const getTicketArticles = (ticketId: number) =>
  request<{ items: ArticleSummary[] }>(`/api/tickets/${ticketId}/articles`);
export const linkArticle = (ticketId: number, articleId: number) =>
  request<{ items: ArticleSummary[] }>(`/api/tickets/${ticketId}/articles/${articleId}`, json("PUT"));
export const unlinkArticle = (ticketId: number, articleId: number) =>
  request<{ items: ArticleSummary[] }>(`/api/tickets/${ticketId}/articles/${articleId}`, json("DELETE"));
export const getTicket = (id: string | number) => request<TicketDetail>(`/api/tickets/${id}`);

export const addMessage = (id: number, kind: MessageKind, body: string) =>
  request<TicketDetail>(`/api/tickets/${id}/messages`, json("POST", { kind, body }));

export const changeTicket = (id: number, changes: TicketChanges) =>
  request<TicketDetail>(`/api/tickets/${id}`, json("PATCH", changes));

export const getSatisfaction = (ticketId: number | string) => request<Satisfaction>(`/api/tickets/${ticketId}/satisfaction`);

export const submitRating = (ticketId: number | string, score: number, comment: string) =>
  request<Satisfaction>(`/api/tickets/${ticketId}/satisfaction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ score, comment }),
  });
