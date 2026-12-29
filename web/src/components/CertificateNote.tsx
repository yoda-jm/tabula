/** CertificateNote says what to do of the browser's warning: tabula makes its own certificate. */
export function CertificateNote() {
  return (
    <p className="muted">
      The browser warns that the connection is not private: tabula makes its own certificate. In Chrome, tap <b>Advanced</b>, then{" "}
      <b>Proceed</b>; in Safari, <b>Show Details</b>, then <b>visit this website</b>.
    </p>
  );
}
