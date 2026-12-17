import { useCallback, useEffect, useState } from "react";
import { formatDesiredAgeRange } from "../../../shared/ageRange";

type AdminRequest = {
  id: number;
  lookingFor: string;
  gender: string;
  preferredGender: string;
  age: number;
  desiredAgeMin: number | null;
  desiredAgeMax: number | null;
  location: string;
  offers: string | null;
  description: string;
  phone: string;
  privacyConsentAt: string;
  photoCount: number;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
};

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => ({})) as { error?: string };
  return body.error || fallback;
}

export default function Admin() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [error, setError] = useState("");

  const loadRequests = useCallback(async () => {
    setLoadingRequests(true);
    setError("");
    try {
      const response = await fetch("/api/admin/requests", { cache: "no-store" });
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!response.ok) throw new Error(await getErrorMessage(response, "Could not load requests."));
      setRequests(await response.json() as AdminRequest[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load requests.");
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/session", { cache: "no-store" })
      .then(async response => {
        if (response.ok) {
          if (active) setAuthenticated(true);
          return;
        }
        if (response.status === 503) {
          if (active) setConfigured(false);
          return;
        }
        if (response.status !== 401) {
          throw new Error(await getErrorMessage(response, "Could not check admin sign-in."));
        }
      })
      .catch(sessionError => {
        if (active) setError(sessionError instanceof Error ? sessionError.message : "Could not check admin sign-in.");
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (authenticated) void loadRequests();
  }, [authenticated, loadRequests]);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response, "Could not sign in."));
      setPassword("");
      setAuthenticated(true);
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : "Could not sign in.");
    }
  }

  async function signOut() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setRequests([]);
  }

  async function updateStatus(id: number, status: "approved" | "rejected") {
    setError("");
    try {
      const response = await fetch(`/api/admin/requests/${id}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response, "Could not update request."));
      await loadRequests();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update request.");
    }
  }

  async function removeRequest(id: number) {
    if (!window.confirm("Permanently delete this request, photo, and contact details?")) return;
    setError("");
    try {
      const response = await fetch(`/api/admin/requests/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await getErrorMessage(response, "Could not delete request."));
      await loadRequests();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete request.");
    }
  }

  if (checkingSession) {
    return <main className="admin-page"><p className="admin-muted">Checking administrator access…</p></main>;
  }

  if (!configured) {
    return <main className="admin-page"><section className="admin-panel admin-login"><p className="eyebrow">PapiConnect / Admin</p><h1>Admin sign-in needs setup</h1><p>Add the admin email, password, session secret, and MySQL <code>DATABASE_URL</code> in Render’s private Environment settings. The app applies the database migration when it starts.</p><a className="btn btn-ghost" href="/">Back to PapiConnect</a></section></main>;
  }

  if (!authenticated) {
    return <main className="admin-page"><section className="admin-panel admin-login"><p className="eyebrow">Private access</p><h1>Administrator sign in</h1><p className="admin-muted">Only the configured administrator can review private photos and contact details.</p><form className="admin-form" onSubmit={signIn}><label>Email<input autoComplete="username" type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label><label>Password<input autoComplete="current-password" type="password" required value={password} onChange={event => setPassword(event.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="btn btn-primary" type="submit">Sign in</button></form><a className="admin-back-link" href="/">Back to PapiConnect</a></section></main>;
  }

  return (
    <main className="admin-page">
      <div className="admin-content">
        <header className="admin-header">
          <div>
            <p className="eyebrow">PapiConnect / Private admin</p>
            <h1>Request review</h1>
            <p className="admin-muted">Photos and personal phone numbers are only loaded in this authenticated admin view.</p>
          </div>
          <div className="admin-header-actions">
            <a className="btn btn-ghost" href="/">View public site</a>
            <button className="btn btn-ghost" onClick={signOut}>Sign out</button>
          </div>
        </header>
        {error && <p className="form-error" role="alert">{error}</p>}
        {loadingRequests ? <p className="admin-muted">Loading requests…</p> : requests.length === 0 ? (
          <section className="admin-panel"><p>No requests yet.</p></section>
        ) : (
          <div className="admin-request-list">
            {requests.map(request => (
              <article className="admin-panel admin-request" key={request.id}>
                <div className="admin-request-photos">
                  {Array.from({ length: request.photoCount }, (_, index) => (
                    <img key={index} src={`/api/admin/requests/${request.id}/photos/${index}`} alt={`Private photo ${index + 1} for request ${request.id}`} loading="lazy" referrerPolicy="no-referrer" />
                  ))}
                </div>
                <div className="admin-request-content">
                  <div className="admin-request-heading">
                    <div>
                      <p className="admin-request-meta">Request #{request.id} · {new Date(request.createdAt).toLocaleString()}</p>
                      <h2>{request.lookingFor}</h2>
                    </div>
                    <span className={`admin-status admin-status-${request.status}`}>{request.status}</span>
                  </div>
                  <p><strong>{request.age} · {request.gender} seeking {request.preferredGender}</strong></p>
                  <p>{formatDesiredAgeRange(request.desiredAgeMin, request.desiredAgeMax)}</p>
                  <p>State and area: {request.location}</p>
                  {request.offers && <p><strong>What I offer:</strong> {request.offers}</p>}
                  {request.description && <p className="admin-description">{request.description}</p>}
                  <p className="admin-private-contact">Private phone / WhatsApp: <a href={`tel:${request.phone}`}>{request.phone}</a></p>
                  <p className="admin-consent">Privacy consent recorded {new Date(request.privacyConsentAt).toLocaleString()}</p>
                  <div className="admin-actions">
                    <button className="btn btn-primary" disabled={request.status === "approved"} onClick={() => void updateStatus(request.id, "approved")}>Approve listing</button>
                    <button className="btn btn-ghost" disabled={request.status === "rejected"} onClick={() => void updateStatus(request.id, "rejected")}>Reject</button>
                    <button className="btn btn-danger" onClick={() => void removeRequest(request.id)}>Delete permanently</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
