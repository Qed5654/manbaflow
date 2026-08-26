import { Navigate, useOutletContext } from "react-router-dom";

export default function RequireSystemAdmin({ children }) {
  const { context } = useOutletContext();
  return context.capabilities.can_manage_system ? children : <Navigate to="/workbench" replace />;
}
