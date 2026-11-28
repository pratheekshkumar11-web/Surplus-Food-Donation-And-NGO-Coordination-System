import { BrowserRouter, Route, Routes } from "react-router-dom";
import Button from "./components/ui/Button.jsx";
import { Card } from "./components/ui/Card.jsx";
import { PageContainer } from "./components/ui/PageContainer.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import PublicLayout from "./layouts/PublicLayout.jsx";
import AdminDashboardPage from "./pages/AdminDashboardPage.jsx";
import DonationDetailsPage from "./pages/DonationDetailsPage.jsx";
import DonationListingPage from "./pages/DonationListingPage.jsx";
import DonorDashboardPage from "./pages/DonorDashboardPage.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import NGODashboardPage from "./pages/NGODashboardPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import SignupPage from "./pages/SignupPage.jsx";
import VolunteerDashboardPage from "./pages/VolunteerDashboardPage.jsx";

function NotFoundPage() {
  return (
    <PublicLayout>
      <PageContainer size="sm">
        <Card className="stack-md" style={{ textAlign: "center", padding: "3rem 1.5rem" }}>
          <h1>Page not found</h1>
          <p className="text-secondary">
            The route you requested does not exist in this application.
          </p>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <Button variant="primary" to="/">
              Return to Landing Page
            </Button>
          </div>
        </Card>
      </PageContainer>
    </PublicLayout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/donations" element={<DonationListingPage />} />
            <Route path="/donations/:id" element={<DonationDetailsPage />} />
            <Route path="/dashboard/donor" element={<DonorDashboardPage />} />
            <Route path="/dashboard/ngo" element={<NGODashboardPage />} />
            <Route
              path="/dashboard/volunteer"
              element={<VolunteerDashboardPage />}
            />
            <Route path="/dashboard/admin" element={<AdminDashboardPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
