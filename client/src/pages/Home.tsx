import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { MAX_REQUEST_PHOTO_BYTES, MAX_REQUEST_PHOTOS, MIN_REQUEST_PHOTOS } from "../../../shared/const";
import { formatDesiredAgeRange, isValidDesiredAgeRange } from "../../../shared/ageRange";

type View = "home" | "request" | "browse" | "terms" | "privacy";
type FormState = { lookingFor: string; gender: string; preferredGender: string; age: string; desiredAgeMin: string; desiredAgeMax: string; location: string; offers: string; description: string; whatsapp: string };
type PublicListing = { id: number; lookingFor: string; gender: string; preferredGender: string; age: number; desiredAgeMin: number | null; desiredAgeMax: number | null; location: string; offers: string | null; description: string };

const PAPICONNECT_WHATSAPP_URL = "https://wa.me/2349024183050";
const PHOTO_COMPRESSION_THRESHOLD_BYTES = 1_500_000;
const MAX_UPLOAD_IMAGE_DIMENSION = 1600;
const initialForm: FormState = { lookingFor: "", gender: "", preferredGender: "", age: "", desiredAgeMin: "", desiredAgeMax: "", location: "", offers: "", description: "", whatsapp: "" };

function getApplicationUrl(requestId: number): string {
  const message = `Hi Papi, I would like to apply for request #${requestId}.`;
  return `${PAPICONNECT_WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
}

async function preparePhotoForUpload(photo: File): Promise<File> {
  if (photo.size <= PHOTO_COMPRESSION_THRESHOLD_BYTES || typeof createImageBitmap !== "function") return photo;

  const bitmap = await createImageBitmap(photo);
  try {
    const scale = Math.min(1, MAX_UPLOAD_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare a photo for upload.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const compressed = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!compressed) throw new Error("Could not prepare a photo for upload.");
    if (compressed.size >= photo.size) return photo;

    const name = photo.name.replace(/\.[^.]+$/, "");
    return new File([compressed], `${name}.jpg`, { type: "image/jpeg", lastModified: photo.lastModified });
  } finally {
    bitmap.close();
  }
}

function AgeGate({ onEnter }: { onEnter: () => void }) {
  return <div className="gate"><div className="gate-panel"><div className="gate-logo"><span>Papi</span><b>Connect</b><i /></div><div className="gate-badge">18<span>+</span></div><p className="eyebrow">Adults only · private by design</p><h1>Keep it casual.<br /><em>Keep it clear.</em></h1><p className="gate-copy">PapiConnect is for adults looking for respectful, consensual casual connections. You must be 18 or older to continue.</p><button className="btn btn-primary btn-wide" onClick={onEnter}>I’m 18+ — Enter <ArrowRight size={17} /></button><p className="gate-note"><LockKeyhole size={13} /> Your visit stays discreet</p></div></div>;
}

function Header({ view, setView }: { view: View; setView: (v: View) => void }) {
  return <header className="topbar"><button className="wordmark" onClick={() => setView("home")}><span>Papi</span><b>Connect</b><i /></button><nav><button className={view === "browse" ? "active" : ""} onClick={() => setView("browse")}>Browse options</button><button className={view === "request" ? "active" : ""} onClick={() => setView("request")}>Make a request</button></nav><span className="age-chip">18+ only</span></header>;
}

function Footer({ setView }: { setView: (v: View) => void }) {
  return <footer><div className="footer-brand"><div className="wordmark"><span>Papi</span><b>Connect</b><i /></div><p>Keep it casual. Keep it clear.</p></div><div className="footer-links"><button onClick={() => setView("terms")}>Terms</button><button onClick={() => setView("privacy")}>Privacy Policy</button><button onClick={() => setView("home")}>18+ Only</button></div><div className="footer-contact"><a className="btn btn-ghost" href={PAPICONNECT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Chat Papi on WhatsApp</a><p>Questions or having a problem? +234 902 418 3050</p></div><p className="copyright">© 2026 PapiConnect · Adults 18+ only</p></footer>;
}

function HomeView({ setView }: { setView: (v: View) => void }) {
  return <main><section className="hero"><div className="hero-glow" /><div className="eyebrow"><span className="dot" /> Casual connections, on your terms</div><h1>Find your<br /><span>next vibe.</span></h1><p className="hero-copy">FWB, fuckmates, hookups, and casual dating—without the noise. Say what you want. Find someone on the same page.</p><div className="hero-actions"><button className="btn btn-primary" onClick={() => setView("request")}>Make a Request <ArrowRight size={18} /></button><button className="btn btn-ghost" onClick={() => setView("browse")}>Browse Available Options</button></div><div className="trust-row"><span><ShieldCheck size={15} /> Discreet by default</span><span><LockKeyhole size={15} /> No public numbers</span></div></section><section className="how"><div className="section-label">01 / How it works</div><div className="how-grid"><div><h2>Simple.<br /><em>Direct.</em></h2></div><div className="steps"><div className="step"><b>01</b><div><h3>Say what you want</h3><p>Tell us the kind of connection you’re open to and where you are.</p></div></div><div className="step"><b>02</b><div><h3>Browse approved options</h3><p>Only non-private details from approved requests appear publicly.</p></div></div><div className="step"><b>03</b><div><h3>Keep contact private</h3><p>Your photos and phone number are only visible to the administrator.</p></div></div></div></div></section><section className="band"><div><Sparkles size={19} /><strong>Low pressure. High clarity.</strong></div><p>Every connection starts with knowing what both people are looking for.</p></section></main>;
}

function RequestView() {
  const [form, setForm] = useState(initialForm);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoInputKey, setPhotoInputKey] = useState(0);
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoPreviews, setPhotoPreviews] = useState<{ file: File; url: string }[]>([]);
  useEffect(() => {
    const previews = photos
      .slice(0, MAX_REQUEST_PHOTOS)
      .map(file => ({ file, url: URL.createObjectURL(file) }));
    setPhotoPreviews(previews);
    return () => previews.forEach(preview => URL.revokeObjectURL(preview.url));
  }, [photos]);
  const update = (key: keyof FormState, value: string) => setForm({ ...form, [key]: value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!form.lookingFor || !form.gender || !form.preferredGender || !form.age || !form.desiredAgeMin || !form.desiredAgeMax || !form.location || !form.offers || !form.whatsapp || photos.length < MIN_REQUEST_PHOTOS) {
      setError(`Please complete all required fields and select at least ${MIN_REQUEST_PHOTOS} photos.`);
      return;
    }
    if (photos.length > MAX_REQUEST_PHOTOS) {
      setError(`You can select up to ${MAX_REQUEST_PHOTOS} photos.`);
      return;
    }
    if (photos.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > MAX_REQUEST_PHOTO_BYTES)) {
      setError("Use JPEG, PNG, or WebP photos that are each 4 MB or smaller.");
      return;
    }
    if ([form.age, form.desiredAgeMin, form.desiredAgeMax].some(value => Number(value) < 18 || Number(value) > 100)) {
      setError("Your age and desired age range must be between 18 and 100.");
      return;
    }
    if (!isValidDesiredAgeRange(Number(form.desiredAgeMin), Number(form.desiredAgeMax))) {
      setError("The minimum desired age cannot be greater than the maximum age.");
      return;
    }
    if (!privacyConfirmed) {
      setError("Please confirm how your photo and contact details will be used.");
      return;
    }

    const controller = new AbortController();
    let timeoutId: number | undefined;
    setBusy(true);
    try {
      const preparedPhotos: File[] = [];
      for (let index = 0; index < photos.length; index++) {
        preparedPhotos.push(await preparePhotoForUpload(photos[index]));
      }

      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => body.append(key, value));
      preparedPhotos.forEach(photo => body.append("photos", photo));
      body.append("privacyConsent", "yes");
      timeoutId = window.setTimeout(() => controller.abort(), 90_000);
      const response = await fetch("/api/requests", { method: "POST", body, signal: controller.signal });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Request could not be sent.");
      setSuccess(true);
      setForm(initialForm);
      setPhotos([]);
      setPhotoInputKey(key => key + 1);
      setPrivacyConfirmed(false);
    } catch (submitError) {
      setError(controller.signal.aborted
        ? "The upload timed out. Your request may still have arrived; check with Papi before submitting again to avoid duplicates."
        : submitError instanceof Error ? submitError.message : "Request could not be sent.");
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      setBusy(false);
    }
  }

  if (success) return <main className="content-page"><div className="success-card"><div className="success-icon"><Check /></div><p className="eyebrow">Request received</p><h1>You’re on the list.</h1><p>Your request is private and will be reviewed by an administrator. Only approved non-private details may appear publicly.</p><button className="btn btn-primary" onClick={() => setSuccess(false)}>Submit another request <ArrowRight size={17} /></button></div></main>;

  return (
    <main className="content-page">
      <div className="page-intro">
        <div className="section-label">02 / Make a request</div>
        <h1>Your next move<br /><em>starts here.</em></h1>
        <p>Tell us a little about what you’re looking for. Keep it clear, keep it respectful.</p>
      </div>
      <form className="request-form" onSubmit={submit}>
        <div className="form-section">
          <div className="section-label">The basics</div>
          <div className="field-grid">
            <Field label="What are you looking for?" required>
              <select required value={form.lookingFor} onChange={e => update("lookingFor", e.target.value)}>
                <option value="">Select one</option>
                {["FWB", "Fuckmate", "Hookup", "One-night", "Serious Relationship", "Other"].map(x => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="Your gender" required>
              <select required value={form.gender} onChange={e => update("gender", e.target.value)}>
                <option value="">Select one</option>
                {["Man", "Woman", "Non-binary", "Prefer not to say"].map(x => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="Preferred gender" required>
              <select required value={form.preferredGender} onChange={e => update("preferredGender", e.target.value)}>
                <option value="">Select one</option>
                {["Men", "Women", "Any", "Non-binary", "No preference"].map(x => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="Your age" required>
              <input required type="number" min="18" max="100" placeholder="18+" value={form.age} onChange={e => update("age", e.target.value)} />
            </Field>
            <Field label="Minimum age you are looking for" required>
              <input required type="number" min="18" max="100" placeholder="18" value={form.desiredAgeMin} onChange={e => update("desiredAgeMin", e.target.value)} />
            </Field>
            <Field label="Maximum age you are looking for" required>
              <input required type="number" min="18" max="100" placeholder="100" value={form.desiredAgeMax} onChange={e => update("desiredAgeMax", e.target.value)} />
            </Field>
            <Field label="State and area" required wide>
              <input required maxLength={80} placeholder="e.g. Lagos, Ajah" value={form.location} onChange={e => update("location", e.target.value)} />
            </Field>
            <p className="field-note field-grid-note">Enter your state and area/neighborhood only. Do not include your street or home address.</p>
          </div>
        </div>
        <div className="form-section">
          <div className="section-label">Your profile</div>
          <Field label="What I offer" required>
            <textarea required maxLength={500} rows={4} placeholder="Describe what you offer in a respectful, clear way." value={form.offers} onChange={e => update("offers", e.target.value)} />
            <span className="counter">{form.offers.length}/500</span>
          </Field>
          <Field label="More about me">
            <textarea maxLength={300} rows={4} placeholder="What else should someone know before they reach out?" value={form.description} onChange={e => update("description", e.target.value)} />
            <span className="counter">{form.description.length}/300</span>
          </Field>
        </div>
        <div className="form-section">
          <div className="section-label">Private contact details</div>
          <Field label="WhatsApp number" required>
            <input required type="tel" minLength={7} maxLength={30} placeholder="Visible only to the administrator" value={form.whatsapp} onChange={e => update("whatsapp", e.target.value)} />
          </Field>
          <p className="field-note"><LockKeyhole size={14} /> Your number is private and is never included in public listings.</p>
          <Field label="Photos" required>
            <input key={photoInputKey} multiple required type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setPhotos(Array.from(event.currentTarget.files ?? []))} />
          </Field>
          <p className="field-note">Select {MIN_REQUEST_PHOTOS}–{MAX_REQUEST_PHOTOS} JPEG, PNG, or WebP photos, up to 4 MB each. Previews are shown here; submitted photos stay private and only the administrator can view them.</p>
          {photoPreviews.length > 0 && <div className="photo-preview-grid">{photoPreviews.map((preview, index) => <figure key={`${preview.file.name}-${preview.file.lastModified}-${index}`}><img src={preview.url} alt={`Selected photo ${index + 1} preview`} /><figcaption>Photo {index + 1}</figcaption></figure>)}</div>}
          <label className="privacy-consent">
            <input required type="checkbox" checked={privacyConfirmed} onChange={e => setPrivacyConfirmed(e.target.checked)} />
            <span>I agree that the administrator can review my photos and phone number. If approved, my age, desired age range, gender, preference, state and area, offer, and description may appear on my public profile. My photos, phone number, and street/home address will not be public.</span>
          </label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button disabled={busy} className="btn btn-primary submit-btn" type="submit">{busy ? "Sending…" : "Send my request"} <ArrowRight size={18} /></button>
        <p className="form-disclaimer">By submitting, you confirm you are 18+ and agree to respectful, consensual communication.</p>
      </form>
    </main>
  );
}
function Field({ label, required, wide, children }: { label: string; required?: boolean; wide?: boolean; children: React.ReactNode }) { return <label className={`field ${wide ? "wide" : ""}`}><span>{label}{required && <b>*</b>}</span><div className="input-wrap">{children}<ChevronDown size={16} className="select-chevron" /></div></label>; }

function BrowseView() {
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/requests")
      .then(async response => {
        if (!response.ok) throw new Error("Approved requests are temporarily unavailable.");
        return await response.json() as PublicListing[];
      })
      .then(data => {
        if (active) setListings(data);
      })
      .catch(() => {
        if (active) setError("Approved requests are temporarily unavailable. Please try again later.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <main className="content-page browse-page">
      <div className="page-intro">
        <div className="section-label">03 / Available now</div>
        <h1>Find your<br /><em>kind of casual.</em></h1>
        <p>Only approved profiles appear here. Photos and personal phone numbers remain private.</p>
      </div>
      <div className="listing-head">
        <span>{loading ? "Loading requests…" : `Showing ${listings.length} approved requests`}</span>
        <span><span className="live-dot" /> Reviewed by PapiConnect</span>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {!loading && !error && listings.length === 0 && <p className="browse-empty">No approved requests yet. Check back later.</p>}
      <div className="listings">
        {listings.map(item => (
          <article className="listing" key={item.id}>
            <div className="listing-top">
              <span className="listing-tag">{item.lookingFor}</span>
              <span className="listing-age">Age {item.age}</span>
            </div>
            <div className="listing-main">
              <div>
                <h2>{item.gender} <span>→</span> {item.preferredGender}</h2>
                <p className="location">{item.location}</p>
              </div>
            </div>
            <details className="listing-profile">
              <summary>Open full profile</summary>
              <div className="listing-profile-content">
                <p><strong>Age:</strong> {item.age} · {formatDesiredAgeRange(item.desiredAgeMin, item.desiredAgeMax)}</p>
                <p><strong>State and area:</strong> {item.location}</p>
                <h3>What I offer</h3>
                <p>{item.offers || "Not provided"}</p>
                {item.description && <><h3>More about me</h3><p className="listing-description">{item.description}</p></>}
              </div>
            </details>
            <a className="btn btn-primary listing-apply" href={getApplicationUrl(item.id)} target="_blank" rel="noopener noreferrer">Apply for this request <ArrowRight size={17} /></a>
            <p className="listing-contact-note"><LockKeyhole size={14} /> Photos and personal phone numbers are private.</p>
          </article>
        ))}
      </div>
      <div className="browse-note">
        <ShieldCheck size={17} />
        <p>Public profiles show state and area only—not street addresses, photos, or personal phone numbers. Always meet in public first and trust your instincts.</p>
      </div>
    </main>
  );
}

function InfoView({ type }: { type: "terms" | "privacy" }) { return <main className="content-page info-page"><div className="page-intro"><div className="section-label">PapiConnect / {type}</div><h1>{type === "terms" ? "Keep it respectful." : "Your privacy matters."}</h1><p>{type === "terms" ? "A few simple rules for a better experience." : "We keep the public side simple and your details private."}</p></div><div className="info-copy"><h2>{type === "terms" ? "Adults only, always" : "What we collect"}</h2><p>PapiConnect is for adults aged 18 and over. Be honest about your age, communicate clearly, respect boundaries, and never pressure anyone. Do not use the platform for harassment, scams, or illegal activity.</p><h2>{type === "terms" ? "Use your judgment" : "What stays private"}</h2><p>Photos and personal phone numbers submitted with a request are stored privately and can only be viewed by the authenticated administrator. If approved, a profile can show the person's age, desired age, gender, preference, state and area, offer, and description. Do not enter a street or home address. Requests are retained until an administrator deletes them.</p></div></main> }

export default function Home() { const [view, setView] = useState<View>("home"); const [entered, setEntered] = useState(false); useEffect(() => { setEntered(localStorage.getItem("papiconnect-18") === "yes"); }, []); const enter = () => { localStorage.setItem("papiconnect-18", "yes"); setEntered(true); }; const content = useMemo(() => view === "home" ? <HomeView setView={setView} /> : view === "request" ? <RequestView /> : view === "browse" ? <BrowseView /> : <InfoView type={view} />, [view]); if (!entered) return <AgeGate onEnter={enter} />; return <div className="site-shell"><Header view={view} setView={setView} />{content}<Footer setView={setView} /></div>; }
