import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/useAuth";
import { LoadingScreen } from "./LoadingScreen";

export function PublicOnlyRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <LoadingScreen label="Loading..." />;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
