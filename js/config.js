// Backend URL. Localhost auto-detected for testing; edit the production
// line below once your backend is deployed on Render (see README.md).
const BACKEND_URL = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  ? "http://localhost:3000"
  : "https://randomchatme-backend.onrender.com"; // <-- replace with your real Render URL after deploy
