import React from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LocationProvider } from './context/LocationContext';
import { SocketProvider } from './context/SocketContext';
import { CallProvider } from './context/CallContext';
import { ToastProvider } from './context/ToastContext';
import { ConfirmDialogProvider } from './context/ConfirmDialogContext';
import { ProtectedRoute, GuestOnlyRoute } from './components/routing/RouteGuards';

// Layout Components
import { Sidebar } from './components/layout/Sidebar';
import { Navbar } from './components/layout/Navbar';
import { MobileNav } from './components/layout/MobileNav';
import { CallModal } from './components/calling/CallModal';
import { IncomingCallDialog } from './components/calling/IncomingCallDialog';

// Page Components
import { LandingPage } from './pages/LandingPage';
import { ExplorePage } from './pages/ExplorePage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { BorrowRequestPage } from './pages/BorrowRequestPage';
import { LendItemPage } from './pages/LendItemPage';
import { ProfilePage } from './pages/ProfilePage';
import { BorrowingDashboard } from './pages/BorrowingDashboard';
import { LendingDashboard } from './pages/LendingDashboard';
import { MessagesPage } from './pages/MessagesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { CommunityPage } from './pages/CommunityPage';
import { ResearchPage } from './pages/ResearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { LoginPage, RegisterPage, ForgotPasswordPage } from './pages/AuthPages';
import { DeliveryLoginPage, DeliveryRegisterPage } from './pages/DeliveryAuthPages';
import { DeliveryPartnerDashboard } from './pages/DeliveryPartnerDashboard';
import { NotFoundPage } from './pages/NotFoundPage';

const MainLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const isAuthPage = [
    '/login',
    '/register',
    '/forgot-password',
    '/delivery/login',
    '/delivery/register'
  ].includes(location.pathname);

  if (isAuthPage) {
    return <main className="min-h-screen bg-th-canvas text-th-text">{children}</main>;
  }

  return (
    <div className="flex min-h-screen bg-th-canvas text-th-text">
      {/* Desktop Sidebar */}
      <Sidebar />

      {/* Main Content Pane */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        <Navbar />
        <main className="flex-1 overflow-x-hidden bg-th-canvas text-th-text">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNav />

      {/* WebRTC Video/Audio Call Overlay (Optional) */}
      <IncomingCallDialog />
      <CallModal />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <ThemeProvider>
        <LocationProvider>
        <SocketProvider>
          <CallProvider>
            <ToastProvider>
              <ConfirmDialogProvider>
                <Router>
                  <MainLayout>
                    <Routes>
                      {/* 1. Landing Page */}
                      <Route path="/" element={<LandingPage />} />

                      {/* 2. Explore / Home */}
                      <Route path="/explore" element={<ExplorePage />} />

                      {/* 3. Item Details */}
                      <Route path="/items/:id" element={<ItemDetailPage />} />

                      {/* 4. Customer: Rent & Delivery Request */}
                      <Route
                        path="/items/:id/borrow"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <BorrowRequestPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/items/:id/rent"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <BorrowRequestPage />
                          </ProtectedRoute>
                        }
                      />

                      {/* 5. Unified Member Dashboard (Items I Rented + My Listed Items & Requests) */}
                      <Route
                        path="/orders"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <BorrowingDashboard initialTab="rented" />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/my-rentals"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <BorrowingDashboard initialTab="rented" />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/dashboard/borrowing"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <BorrowingDashboard initialTab="rented" />
                          </ProtectedRoute>
                        }
                      />

                      {/* 6. Legacy Listing Routes -> Tab 2 of Unified Dashboard */}
                      <Route
                        path="/provider"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <LendingDashboard />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/provider/items"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <LendingDashboard />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/provider/requests"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <LendingDashboard />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/provider/rentals"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <LendingDashboard />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/dashboard/lending"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <LendingDashboard />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/lend"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <LendItemPage />
                          </ProtectedRoute>
                        }
                      />

                      {/* 7. Delivery Partner Portal */}
                      <Route
                        path="/delivery"
                        element={
                          <ProtectedRoute allowedScope="delivery_partner">
                            <DeliveryPartnerDashboard />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/delivery/login"
                        element={
                          <GuestOnlyRoute>
                            <DeliveryLoginPage />
                          </GuestOnlyRoute>
                        }
                      />
                      <Route
                        path="/delivery/register"
                        element={
                          <GuestOnlyRoute>
                            <DeliveryRegisterPage />
                          </GuestOnlyRoute>
                        }
                      />

                      {/* 8. User Profile */}
                      <Route
                        path="/profile"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <ProfilePage />
                          </ProtectedRoute>
                        }
                      />
                      <Route path="/users/:id" element={<ProfilePage />} />

                      {/* 9. Real-time Messaging & Chat */}
                      <Route
                        path="/messages"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <MessagesPage />
                          </ProtectedRoute>
                        }
                      />

                      {/* 10. Notifications */}
                      <Route
                        path="/notifications"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <NotificationsPage />
                          </ProtectedRoute>
                        }
                      />

                      {/* 11. Community Feed */}
                      <Route path="/community" element={<CommunityPage />} />

                      {/* 12. Academic Research Study Viva Dashboard */}
                      <Route path="/research" element={<ResearchPage />} />

                      {/* 13. Settings */}
                      <Route
                        path="/settings"
                        element={
                          <ProtectedRoute allowedScope="standard_user">
                            <SettingsPage />
                          </ProtectedRoute>
                        }
                      />

                      {/* 14. Authentication Suite */}
                      <Route
                        path="/login"
                        element={
                          <GuestOnlyRoute>
                            <LoginPage />
                          </GuestOnlyRoute>
                        }
                      />
                      <Route
                        path="/register"
                        element={
                          <GuestOnlyRoute>
                            <RegisterPage />
                          </GuestOnlyRoute>
                        }
                      />
                      <Route
                        path="/forgot-password"
                        element={
                          <GuestOnlyRoute>
                            <ForgotPasswordPage />
                          </GuestOnlyRoute>
                        }
                      />

                      {/* Proper 404 Not Found Fallback */}
                      <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                  </MainLayout>
                </Router>
              </ConfirmDialogProvider>
            </ToastProvider>
          </CallProvider>
        </SocketProvider>
        </LocationProvider>
      </ThemeProvider>
    </AuthProvider>
  );
};

export default App;
