import SignOut from "./SignOut";

export default function NoAccess() {
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="p" style={{ width: "min(420px, 100%)" }}>
        <h3>אין לך גישה לאתר הזה</h3>
        <p className="foot">החשבון שהתחברת איתו לא ברשימת המורשים.</p>
        <SignOut />
      </div>
    </div>
  );
}
