import { Link } from "react-router-dom";

export default function Home() {
  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <div style={styles.logo}>INVIGIL</div>

        <h1 style={styles.title}>
          Examination & Lecture Platform
        </h1>

        <p style={styles.subtitle}>
          Secure examinations, live lectures, and student learning in one platform.
        </p>

        <div style={styles.cards}>
          <div style={styles.card}>
            

            <h2 style={styles.cardTitle}>
              Lecturer / Invigilator
            </h2>

            <p style={styles.cardText}>
              Create and manage examinations, monitor candidates,
              conduct live lectures, and manage your courses.
            </p>

            <Link to="/examiner/login" style={styles.primaryButton}>
              Sign in →
            </Link>

            <Link to="/examiner/register" style={styles.secondaryLink}>
              Create lecturer account
            </Link>
          </div>

          <div style={styles.card}>

            <h2 style={styles.cardTitle}>
              Student
            </h2>

            <p style={styles.cardText}>
              Join an examination, attend live lectures,
              and access your student learning portal.
            </p>

            <Link to="/lecture" style={styles.primaryButton}>
              Join lecture →
            </Link>

            <Link to="/student/login" style={styles.secondaryLink}>
              Student portal
            </Link>

            <Link to="/join" style={styles.examLink}>
  Have an exam code? Join examination
</Link>
          </div>
        </div>

        <p style={styles.footer}>
          Secure • Connected • Built for modern teaching and assessment
        </p>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "40px 20px",
    boxSizing: "border-box",
    fontFamily:
      "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },

  container: {
    width: "100%",
    maxWidth: "1050px",
    textAlign: "center",
  },

  logo: {
    fontSize: "18px",
    fontWeight: "800",
    letterSpacing: "3px",
    marginBottom: "18px",
  },

  title: {
    fontSize: "42px",
    lineHeight: "1.15",
    margin: "0 0 14px",
    fontWeight: "800",
  },

  subtitle: {
    maxWidth: "650px",
    margin: "0 auto 45px",
    fontSize: "18px",
    lineHeight: "1.6",
  },

  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
    gap: "28px",
    textAlign: "left",
  },

  card: {
    background: "#ffffff",
    borderRadius: "20px",
    padding: "36px",
    boxShadow: "0 12px 35px rgba(0, 0, 0, 0.08)",
  },

  icon: {
    fontSize: "42px",
    marginBottom: "18px",
  },

  cardTitle: {
    fontSize: "25px",
    margin: "0 0 12px",
    fontWeight: "750",
  },

  cardText: {
    fontSize: "15px",
    lineHeight: "1.65",
    marginBottom: "26px",
  },

  primaryButton: {
    display: "block",
    textAlign: "center",
    textDecoration: "none",
    background: "#111827",
    color: "#ffffff",
    padding: "14px 20px",
    borderRadius: "10px",
    fontWeight: "700",
    marginBottom: "14px",
  },

  secondaryLink: {
    display: "block",
    textAlign: "center",
    textDecoration: "none",
    padding: "10px",
    fontWeight: "600",
  },

  examLink: {
    display: "block",
    textAlign: "center",
    textDecoration: "none",
    marginTop: "12px",
    fontSize: "14px",
  },

  footer: {
    marginTop: "38px",
    fontSize: "13px",
  },
};