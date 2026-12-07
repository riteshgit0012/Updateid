import { useRef, useState } from "react";
import { Upload, RotateCcw } from "lucide-react";
import { useAuth } from "../auth.jsx";
import { api } from "../api";
import { AvatarBadge, PRESET_AVATARS, getInitials } from "../avatars.jsx";

function resizeImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read the selected image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function Profile() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  async function saveProfile(nextName, nextAvatar, successText) {
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const updated = await api("/me", {
        method: "PUT",
        body: { name: nextName, avatar: nextAvatar },
      });
      setUser(updated);
      setMsg({ type: "ok", text: successText });
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  function submitName(e) {
    e.preventDefault();
    saveProfile(name, undefined, "Profile updated");
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      await saveProfile(user.name, dataUrl, "Profile photo updated");
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    }
  }

  return (
    <section className="panel">
      <div className="profile-head">
        <div>
          <h3>My Profile</h3>
          <p className="muted">Update your name, choose an icon, or upload your own profile image.</p>
        </div>
      </div>

      <div className="avatar-section">
        <AvatarBadge user={user} size={68} />
        <div className="avatar-actions">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            onChange={handleFile}
          />
          <button type="button" className="btn-solid" disabled={busy} onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> Upload image
          </button>
          {user.avatar && (
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => saveProfile(user.name, "", "Reset to initials")}
            >
              <RotateCcw size={15} /> Use initials
            </button>
          )}
        </div>
      </div>

      <div className="avatar-picker">
        <span className="picker-label">Or choose an icon</span>
        <div className="avatar-grid">
          <button
            type="button"
            className={"avatar-opt" + (!user.avatar ? " selected" : "")}
            disabled={busy}
            onClick={() => saveProfile(user.name, "", "Icon updated")}
            title="Initials"
          >
            <span className="avatar" style={{ width: 42, height: 42, fontSize: 14 }}>
              {getInitials(user.name)}
            </span>
            <small>Initials</small>
          </button>

          {PRESET_AVATARS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={"avatar-opt" + (user.avatar === item.id ? " selected" : "")}
              disabled={busy}
              onClick={() => saveProfile(user.name, item.id, "Icon updated")}
              title={item.label}
            >
              <AvatarBadge user={user} avatarOverride={item.id} size={42} />
              <small>{item.label}</small>
            </button>
          ))}
        </div>
      </div>

      <dl className="profile-grid">
        <div><dt>Username</dt><dd>{user.username}</dd></div>
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div><dt>Member since</dt><dd>{user.created_at.slice(0, 10)}</dd></div>
      </dl>

      <form onSubmit={submitName} className="inline-form">
        <label htmlFor="pname">Full name</label>
        <input id="pname" className="plain-input" value={name} minLength={2}
          onChange={(e) => setName(e.target.value)} required />
        <button className="btn-solid" disabled={busy || name === user.name}>Save changes</button>
        {msg.text && <span className={"msg " + msg.type}>{msg.text}</span>}
      </form>
    </section>
  );
}
