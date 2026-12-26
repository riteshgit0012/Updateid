import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import Login from "./pages/Login.jsx";

const Register = lazy(() => import("./pages/Register.jsx"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail.jsx"));
const ResetPassword = lazy(() => import("./pages/ResetPassword.jsx"));
const DashboardLayout = lazy(() => import("./pages/DashboardLayout.jsx"));
const DashboardHome = lazy(() => import("./pages/DashboardHome.jsx"));
const Profile = lazy(() => import("./pages/Profile.jsx"));
const EolPage = lazy(() => import("./pages/EolPage.jsx"));
const LabPage = lazy(() => import("./pages/lab.jsx"));
const BmsParameterPage = lazy(() => import("./pages/bmsparameter.jsx"));
const MappingPage = lazy(() => import("./pages/mapping.jsx"));
const PasscodeGate = lazy(() => import("./components/PasscodeGate.jsx"));
const UserCredentialsPage = lazy(() => import("./pages/UserCredentialsPage.jsx"));
const BatteryInfoPage = lazy(() => import("./pages/BatteryInfoPage.jsx"));
const DataPage = lazy(() => import("./pages/DataPage.jsx"));

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-screen">Loading…</div>;
  return user ? children : <Navigate to="/login" replace />;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-screen">Loading…</div>;
  return user ? <Navigate to="/dashboard" replace /> : children;
}

export default function App() {
  return (
    <Suspense fallback={<div className="center-screen">Loading…</div>}>
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/dashboard" element={<Protected><DashboardLayout /></Protected>}>
          <Route index element={<DashboardHome />} />
          <Route path="profile" element={<Profile />} />
          <Route path="eol" element={<EolPage />} />
          <Route path="lab" element={<LabPage />} />
          <Route path="bms" element={<BmsParameterPage />} />
          <Route path="mapping" element={<MappingPage />} />
          <Route
            path="users"
            element={
              <PasscodeGate key="users">
                <UserCredentialsPage />
              </PasscodeGate>
            }
          />
          <Route
            path="battery-info"
            element={
              <PasscodeGate key="battery-info">
                <BatteryInfoPage />
              </PasscodeGate>
            }
          />
          <Route path=":section" element={<DataPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
}
