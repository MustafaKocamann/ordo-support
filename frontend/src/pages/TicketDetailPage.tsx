import { Link, useParams } from "react-router-dom";
import { SatisfactionPanel } from "../components/SatisfactionPanel";

// Placeholder: the ticket detail feature replaces this page.
export function TicketDetailPage() {
  const { id } = useParams();
  return (
    <div className="page">
      <p className="crumbs">
        <Link to="/tickets">Tickets</Link>
      </p>
      <h1>
        Ticket <span className="mono">#{id}</span>
      </h1>
      <div className="panel empty">The conversation for this ticket isn't built yet.</div>
      <SatisfactionPanel ticketId={id!} />
    </div>
  );
}
