import { useCallback, useEffect, useMemo, useState } from "react";
import ImpactAnalyticsPanel from "../components/analytics/ImpactAnalyticsPanel.jsx";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Checkbox, Input, Select, Textarea } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import DashboardLayout from "../layouts/DashboardLayout.jsx";
import {
  fetchAdminAuditLogs,
  fetchAdminDashboard,
  fetchAdminDeliveries,
  fetchAdminDonations,
  fetchAdminReports,
  fetchAdminUsers,
  fetchAdminVerificationHistory,
  fetchAdminVerifications,
  reviewAdminReport,
  updateAdminUserStatus,
  verifyAdminDonor,
  verifyAdminNgo,
} from "../services/api.js";
import {
  DELIVERY_STATUS_META,
  DONATION_STATUS_META,
  REPORT_REASON_LABELS,
  REPORT_STATUS_META,
  VERIFICATION_STATUS_META,
  formatDateTime,
} from "../utils/donationFormatters.js";

const NAV_ITEMS = [
  { label: "Dashboard Metrics", href: "#admin-overview" },
  { label: "Impact Analytics", href: "#admin-impact" },
  { label: "Verifications", href: "#ngo-verification" },
  { label: "Users", href: "#user-governance" },
  { label: "Reported Donations", href: "#reported-donations" },
  { label: "Donations & Deliveries", href: "#oversight-records" },
  { label: "Audit Logs", href: "#audit-logs" },
];

function PaginationBar({ pagination, onPageChange }) {
  if (!pagination || pagination.totalPages <= 1) return null;
  return (
    <div className="row-between" style={{ paddingTop: "0.75rem" }}>
      <span className="text-xs text-muted">
        Page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
      </span>
      <div className="row-wrap">
        <Button
          variant="outline"
          size="sm"
          disabled={!pagination.hasPrevPage}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!pagination.hasNextPage}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const { user, isAuthenticated } = useAuth();
  const isAdminSession = isAuthenticated && user?.role === "ADMIN";

  const [metricsData, setMetricsData] = useState(null);
  const [error, setError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  // 1. Verifications + History
  const [verifFilter, setVerifFilter] = useState({
    targetType: "ALL",
    verificationStatus: "ALL",
    search: "",
    page: 1,
    limit: 6,
  });
  const [verifications, setVerifications] = useState([]);
  const [verifPagination, setVerifPagination] = useState(null);
  const [verifHistory, setVerifHistory] = useState([]);
  const [verifHistoryPagination, setVerifHistoryPagination] = useState(null);
  const [historyPage, setHistoryPage] = useState(1);

  // 2. Users Governance
  const [userFilter, setUserFilter] = useState({
    role: "ALL",
    accountStatus: "ALL",
    search: "",
    page: 1,
    limit: 6,
  });
  const [usersList, setUsersList] = useState([]);
  const [usersPagination, setUsersPagination] = useState(null);

  // 3. Reported Donations
  const [reportFilter, setReportFilter] = useState({
    status: "ALL",
    reason: "ALL",
    search: "",
    page: 1,
    limit: 6,
  });
  const [reports, setReports] = useState([]);
  const [reportsPagination, setReportsPagination] = useState(null);

  // 4. Donations & Deliveries Oversight
  const [donationFilter, setDonationFilter] = useState({
    status: "ALL",
    search: "",
    page: 1,
    limit: 5,
  });
  const [adminDonations, setAdminDonations] = useState([]);
  const [donationsPagination, setDonationsPagination] = useState(null);

  const [deliveryFilter, setDeliveryFilter] = useState({
    status: "ALL",
    search: "",
    page: 1,
    limit: 5,
  });
  const [adminDeliveries, setAdminDeliveries] = useState([]);
  const [deliveriesPagination, setDeliveriesPagination] = useState(null);

  // 5. Audit Logs
  const [auditFilter, setAuditFilter] = useState({
    entityType: "",
    search: "",
    page: 1,
    limit: 8,
  });
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditPagination, setAuditPagination] = useState(null);

  // Modals
  const [modalError, setModalError] = useState("");
  const [selectedVerif, setSelectedVerif] = useState(null);
  const [verifDecision, setVerifDecision] = useState("VERIFIED");
  const [verifNotes, setVerifNotes] = useState("");
  const [busyModal, setBusyModal] = useState(false);

  const [selectedUserTarget, setSelectedUserTarget] = useState(null);
  const [userNextStatus, setUserNextStatus] = useState("SUSPENDED");
  const [userReason, setUserReason] = useState("");

  const [selectedReport, setSelectedReport] = useState(null);
  const [reportNextStatus, setReportNextStatus] = useState("RESOLVED_VALID");
  const [reportNotes, setReportNotes] = useState("");
  const [reportCancelDonation, setReportCancelDonation] = useState(false);

  const loadSummary = useCallback(
    async (signal) => {
      if (!isAdminSession) return;
      const res = await fetchAdminDashboard(signal);
      setMetricsData(res?.data?.metrics || null);
    },
    [isAdminSession]
  );

  const loadVerifications = useCallback(
    async (signal) => {
      if (!isAdminSession) return;
      const [vRes, hRes] = await Promise.all([
        fetchAdminVerifications(verifFilter, signal),
        fetchAdminVerificationHistory({ page: historyPage, limit: 5 }, signal),
      ]);
      setVerifications(vRes?.data?.verifications || []);
      setVerifPagination(vRes?.meta?.pagination || null);
      setVerifHistory(hRes?.data?.history || []);
      setVerifHistoryPagination(hRes?.meta?.pagination || null);
    },
    [isAdminSession, verifFilter, historyPage]
  );

  const loadUsers = useCallback(
    async (signal) => {
      if (!isAdminSession) return;
      const res = await fetchAdminUsers(userFilter, signal);
      setUsersList(res?.data?.users || []);
      setUsersPagination(res?.meta?.pagination || null);
    },
    [isAdminSession, userFilter]
  );

  const loadReports = useCallback(
    async (signal) => {
      if (!isAdminSession) return;
      const res = await fetchAdminReports(reportFilter, signal);
      setReports(res?.data?.reports || []);
      setReportsPagination(res?.meta?.pagination || null);
    },
    [isAdminSession, reportFilter]
  );

  const loadOversight = useCallback(
    async (signal) => {
      if (!isAdminSession) return;
      const [dRes, delivRes] = await Promise.all([
        fetchAdminDonations(donationFilter, signal),
        fetchAdminDeliveries(deliveryFilter, signal),
      ]);
      setAdminDonations(dRes?.data?.donations || []);
      setDonationsPagination(dRes?.meta?.pagination || null);
      setAdminDeliveries(delivRes?.data?.deliveries || []);
      setDeliveriesPagination(delivRes?.meta?.pagination || null);
    },
    [isAdminSession, donationFilter, deliveryFilter]
  );

  const loadAuditLogs = useCallback(
    async (signal) => {
      if (!isAdminSession) return;
      const res = await fetchAdminAuditLogs(auditFilter, signal);
      setAuditLogs(res?.data?.auditLogs || []);
      setAuditPagination(res?.meta?.pagination || null);
    },
    [isAdminSession, auditFilter]
  );

  const refreshAll = useCallback(async () => {
    if (!isAdminSession) return;
    setError("");
    try {
      await Promise.all([
        loadSummary(),
        loadVerifications(),
        loadUsers(),
        loadReports(),
        loadOversight(),
        loadAuditLogs(),
      ]);
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message || "Unable to load administrator console data.");
      }
    }
  }, [
    isAdminSession,
    loadSummary,
    loadVerifications,
    loadUsers,
    loadReports,
    loadOversight,
    loadAuditLogs,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    if (isAdminSession) {
      loadSummary(controller.signal).catch((err) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    }
    return () => controller.abort();
  }, [isAdminSession, loadSummary]);

  useEffect(() => {
    const controller = new AbortController();
    const handleLoadErr = (err) => {
      if (err.name !== "AbortError") {
        setError((prev) => prev || err.message || "Unable to load administrator data.");
      }
    };
    loadVerifications(controller.signal).catch(handleLoadErr);
    return () => controller.abort();
  }, [loadVerifications]);

  useEffect(() => {
    const controller = new AbortController();
    loadUsers(controller.signal).catch((err) => {
      if (err.name !== "AbortError") {
        setError((prev) => prev || err.message || "Unable to load users.");
      }
    });
    return () => controller.abort();
  }, [loadUsers]);

  useEffect(() => {
    const controller = new AbortController();
    loadReports(controller.signal).catch((err) => {
      if (err.name !== "AbortError") {
        setError((prev) => prev || err.message || "Unable to load reports.");
      }
    });
    return () => controller.abort();
  }, [loadReports]);

  useEffect(() => {
    const controller = new AbortController();
    loadOversight(controller.signal).catch((err) => {
      if (err.name !== "AbortError") {
        setError((prev) => prev || err.message || "Unable to load oversight records.");
      }
    });
    return () => controller.abort();
  }, [loadOversight]);

  useEffect(() => {
    const controller = new AbortController();
    loadAuditLogs(controller.signal).catch((err) => {
      if (err.name !== "AbortError") {
        setError((prev) => prev || err.message || "Unable to load audit logs.");
      }
    });
    return () => controller.abort();
  }, [loadAuditLogs]);

  const metricCards = useMemo(() => {
    if (!metricsData) {
      return [
        { label: "Total Users", value: "—", meta: "Admin sign-in required" },
        { label: "Available Donations", value: "—", meta: "Open batches" },
        { label: "Active Deliveries", value: "—", meta: "In progress" },
        { label: "Pending Verifications", value: "—", meta: "NGO & Donor queue" },
      ];
    }

    return [
      {
        label: "Total Users",
        value: String(metricsData.totalUsers),
        meta: `${metricsData.totalDonors} Donors • ${metricsData.totalNgos} NGOs • ${metricsData.totalVolunteers} Volunteers`,
      },
      {
        label: "Available Donations",
        value: String(metricsData.availableDonations),
        meta: `${metricsData.completedDonations} Completed • ${metricsData.cancelledAndExpiredDonations} Cancelled/Expired`,
      },
      {
        label: "Active Deliveries",
        value: String(metricsData.activeDeliveries),
        meta: "Requested, assigned, or in transit",
      },
      {
        label: "Pending Verifications",
        value: String(metricsData.pendingVerificationRequests),
        meta: `${metricsData.pendingNgoVerifications} NGO • ${metricsData.pendingDonorVerifications} Donor • ${metricsData.openReportedDonations} Open Reports`,
      },
    ];
  }, [metricsData]);

  const openVerificationModal = (item) => {
    setModalError("");
    setSelectedVerif(item);
    setVerifDecision(
      item.verificationStatus === "REJECTED" ? "REJECTED" : "VERIFIED"
    );
    setVerifNotes(item.verificationNotes || "");
  };

  const handleSaveVerification = async (event) => {
    event.preventDefault();
    if (!selectedVerif) return;
    setBusyModal(true);
    setError("");
    setModalError("");
    setActionNotice("");
    try {
      const payload = {
        verificationStatus: verifDecision,
        notes: verifNotes.trim() || undefined,
      };
      if (selectedVerif.targetType === "NGO") {
        await verifyAdminNgo(selectedVerif.id, payload);
      } else {
        await verifyAdminDonor(selectedVerif.id, payload);
      }
      setActionNotice(
        `Updated ${selectedVerif.targetType} verification for "${selectedVerif.organizationName}" to ${verifDecision}.`
      );
      setSelectedVerif(null);
      await refreshAll();
    } catch (err) {
      setModalError(err.message || "Unable to save verification decision.");
    } finally {
      setBusyModal(false);
    }
  };

  const handleSaveUserStatus = async (event) => {
    event.preventDefault();
    if (!selectedUserTarget) return;
    setBusyModal(true);
    setError("");
    setModalError("");
    setActionNotice("");
    try {
      await updateAdminUserStatus(selectedUserTarget.id, {
        accountStatus: userNextStatus,
        reason: userReason.trim() || undefined,
      });
      setActionNotice(
        `Account status for ${selectedUserTarget.fullName} set to ${userNextStatus}.`
      );
      setSelectedUserTarget(null);
      setUserReason("");
      await refreshAll();
    } catch (err) {
      setModalError(err.message || "Unable to update account status.");
    } finally {
      setBusyModal(false);
    }
  };

  const handleSaveReportReview = async (event) => {
    event.preventDefault();
    if (!selectedReport) return;
    if (reportNotes.trim().length < 3) {
      setModalError("Please provide at least 3 characters of resolution notes.");
      return;
    }
    setBusyModal(true);
    setError("");
    setModalError("");
    setActionNotice("");
    try {
      await reviewAdminReport(selectedReport.id, {
        status: reportNextStatus,
        resolutionNotes: reportNotes.trim(),
        cancelDonation: reportCancelDonation,
      });
      setActionNotice(
        `Report on "${selectedReport.donation?.title || "donation"}" marked ${reportNextStatus}.`
      );
      setSelectedReport(null);
      setReportNotes("");
      setReportCancelDonation(false);
      await refreshAll();
    } catch (err) {
      setModalError(err.message || "Unable to record report review decision.");
    } finally {
      setBusyModal(false);
    }
  };

  return (
    <DashboardLayout
      role="admin"
      roleLabel="System Administrator"
      userName={user?.fullName || "Platform Administrator"}
      organization="Governance, Safety & Compliance"
      navItems={NAV_ITEMS}
      actions={
        <div className="row-wrap">
          {isAdminSession && (
            <Button variant="outline" size="sm" onClick={() => refreshAll()}>
              Refresh Dashboard
            </Button>
          )}
          <Button variant="outline" size="sm" to="/donations">
            Public Listings
          </Button>
        </div>
      }
    >
      <div id="admin-overview">
        <MetricGrid metrics={metricCards} />
      </div>

      {!isAdminSession ? (
        <Card className="stack-md">
          <h2 style={{ fontSize: "1.25rem" }}>Administrator Sign-In Required</h2>
          <p className="text-sm text-secondary">
            Only authenticated <strong>ADMIN</strong> accounts can view system
            governance metrics, approve or reject NGO/Donor verifications,
            suspend accounts, review reported donations, or inspect audit logs.
          </p>
          <div className="row-wrap">
            <Button variant="primary" size="sm" to="/login">
              Sign In as Administrator
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {metricsData && (
            <Card variant="subtle">
              <div className="grid-4 text-xs text-secondary">
                <div>
                  <strong>Donors:</strong> {metricsData.totalDonors}
                </div>
                <div>
                  <strong>NGOs:</strong> {metricsData.totalNgos}
                </div>
                <div>
                  <strong>Volunteers:</strong> {metricsData.totalVolunteers}
                </div>
                <div>
                  <strong>Cancelled / Expired:</strong>{" "}
                  {metricsData.cancelledDonations} / {metricsData.expiredDonations}
                </div>
              </div>
            </Card>
          )}

          {error && (
            <div className="alert-banner alert-banner--terracotta" role="alert">
              <strong className="text-sm">Admin Action Error</strong>
              <p className="text-sm text-secondary">{error}</p>
            </div>
          )}

          {actionNotice && (
            <div className="alert-banner" role="status">
              <strong className="text-sm">Action Recorded in Audit Log</strong>
              <p className="text-sm text-secondary">{actionNotice}</p>
            </div>
          )}

          {/* 1. Impact Analytics Charts */}
          <section id="admin-impact">
            <ImpactAnalyticsPanel title="Platform Impact Analytics" />
          </section>

          {/* 2. NGO & Donor Verification Queue + Verification History */}
          <section id="ngo-verification" className="stack-md">
            <SectionPanel
              title="NGO &amp; Donor Verification Queue"
              subtitle="Approve or reject organizations with verification notes. Only administrators can modify verification status."
            >
              <div className="stack-md">
                <div className="grid-3">
                  <Select
                    label="Entity Type"
                    value={verifFilter.targetType}
                    onChange={(e) =>
                      setVerifFilter((p) => ({
                        ...p,
                        targetType: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Entities (NGO & Donor)" },
                      { value: "NGO", label: "NGOs Only" },
                      { value: "DONOR", label: "Donors Only" },
                    ]}
                  />
                  <Select
                    label="Verification Status"
                    value={verifFilter.verificationStatus}
                    onChange={(e) =>
                      setVerifFilter((p) => ({
                        ...p,
                        verificationStatus: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Statuses" },
                      { value: "PENDING", label: "Pending Review" },
                      { value: "VERIFIED", label: "Verified" },
                      { value: "REJECTED", label: "Rejected" },
                    ]}
                  />
                  <Input
                    label="Search Organization or License ID"
                    placeholder="Organization name or registration #"
                    value={verifFilter.search}
                    onChange={(e) =>
                      setVerifFilter((p) => ({
                        ...p,
                        search: e.target.value,
                        page: 1,
                      }))
                    }
                  />
                </div>

                {verifications.length === 0 ? (
                  <p className="text-sm text-secondary">
                    No verification profiles match these filters.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Organization</th>
                          <th>Type &amp; Scope</th>
                          <th>Registration / FSSAI ID</th>
                          <th>Status</th>
                          <th>Decision</th>
                        </tr>
                      </thead>
                      <tbody>
                        {verifications.map((item) => {
                          const vMeta =
                            VERIFICATION_STATUS_META[item.verificationStatus] ||
                            VERIFICATION_STATUS_META.PENDING;
                          return (
                            <tr key={`${item.targetType}-${item.id}`}>
                              <td>
                                <strong>{item.organizationName}</strong>
                                <div className="text-xs text-muted">
                                  Contact: {item.contactPerson}
                                </div>
                              </td>
                              <td>
                                <Badge variant="neutral">{item.targetType}</Badge>{" "}
                                <span className="text-xs text-secondary">
                                  {item.serviceScope}
                                </span>
                              </td>
                              <td>{item.credentialLabel}</td>
                              <td>
                                <Badge variant={vMeta.variant}>
                                  {vMeta.label}
                                </Badge>
                                {item.verificationNotes && (
                                  <div className="text-xs text-muted">
                                    Note: {item.verificationNotes}
                                  </div>
                                )}
                              </td>
                              <td>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openVerificationModal(item)}
                                >
                                  Review &amp; Decide
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <PaginationBar
                  pagination={verifPagination}
                  onPageChange={(page) =>
                    setVerifFilter((p) => ({ ...p, page }))
                  }
                />
              </div>
            </SectionPanel>

            <SectionPanel
              title="Verification Decision History"
              subtitle="Immutable history of approvals and rejections across NGO and Donor profiles."
            >
              {verifHistory.length === 0 ? (
                <p className="text-sm text-secondary">
                  No verification decisions recorded yet.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Entity</th>
                        <th>Transition</th>
                        <th>Notes</th>
                        <th>Reviewed By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {verifHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="text-xs">{formatDateTime(h.createdAt)}</td>
                          <td>
                            <Badge variant="neutral">{h.targetType}</Badge>{" "}
                            <strong>{h.organizationName}</strong>
                          </td>
                          <td className="text-xs">
                            {h.previousStatus} &rarr;{" "}
                            <strong>{h.newStatus}</strong>
                          </td>
                          <td className="text-xs text-secondary">
                            {h.notes || "—"}
                          </td>
                          <td className="text-xs text-muted">
                            {h.reviewedBy?.fullName || "Admin"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <PaginationBar
                pagination={verifHistoryPagination}
                onPageChange={setHistoryPage}
              />
            </SectionPanel>
          </section>

          {/* 2. Account Status & User Governance */}
          <section id="user-governance">
            <SectionPanel
              title="User Governance"
              subtitle="Suspend or reactivate user accounts while shielding unnecessary personal contact and GPS details."
            >
              <div className="stack-md">
                <div className="grid-3">
                  <Select
                    label="Role"
                    value={userFilter.role}
                    onChange={(e) =>
                      setUserFilter((p) => ({
                        ...p,
                        role: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Roles" },
                      { value: "DONOR", label: "Donors" },
                      { value: "NGO", label: "NGOs" },
                      { value: "VOLUNTEER", label: "Volunteers" },
                      { value: "ADMIN", label: "Administrators" },
                    ]}
                  />
                  <Select
                    label="Account Status"
                    value={userFilter.accountStatus}
                    onChange={(e) =>
                      setUserFilter((p) => ({
                        ...p,
                        accountStatus: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Statuses" },
                      { value: "ACTIVE", label: "Active" },
                      { value: "SUSPENDED", label: "Suspended" },
                      { value: "INACTIVE", label: "Inactive" },
                    ]}
                  />
                  <Input
                    label="Search Name or Org"
                    placeholder="Filter user accounts"
                    value={userFilter.search}
                    onChange={(e) =>
                      setUserFilter((p) => ({
                        ...p,
                        search: e.target.value,
                        page: 1,
                      }))
                    }
                  />
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>User (Privacy Masked)</th>
                        <th>Role &amp; Organization</th>
                        <th>Account Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersList.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <strong>{u.fullName}</strong>
                            <div className="text-xs text-muted">
                              {u.emailMasked || "Hidden"}
                            </div>
                          </td>
                          <td>
                            <Badge variant="neutral">{u.role}</Badge>{" "}
                            <span className="text-xs text-secondary">
                              {u.donorProfile?.organizationName ||
                                u.ngoProfile?.organizationName ||
                                u.volunteerProfile?.serviceArea ||
                                "Platform Governance"}
                            </span>
                          </td>
                          <td>
                            <Badge
                              variant={
                                u.accountStatus === "ACTIVE"
                                  ? "mint"
                                  : "terracotta"
                              }
                            >
                              {u.accountStatus}
                            </Badge>
                          </td>
                          <td>
                            {u.id === user?.id ? (
                              <span className="text-xs text-muted">
                                Current Admin
                              </span>
                            ) : (
                              <Button
                                variant={
                                  u.accountStatus === "ACTIVE"
                                    ? "terracotta"
                                    : "primary"
                                }
                                size="sm"
                                onClick={() => {
                                  setModalError("");
                                  setSelectedUserTarget(u);
                                  setUserNextStatus(
                                    u.accountStatus === "ACTIVE"
                                      ? "SUSPENDED"
                                      : "ACTIVE"
                                  );
                                  setUserReason("");
                                }}
                              >
                                {u.accountStatus === "ACTIVE"
                                  ? "Suspend"
                                  : "Reactivate"}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  pagination={usersPagination}
                  onPageChange={(page) =>
                    setUserFilter((p) => ({ ...p, page }))
                  }
                />
              </div>
            </SectionPanel>
          </section>

          {/* 3. Reported Donations Review */}
          <section id="reported-donations">
            <SectionPanel
              title="Reported Donations &amp; Food Safety Triage"
              subtitle="Review community food-safety or compliance reports and withdraw unsafe listings when confirmed."
            >
              <div className="stack-md">
                <div className="grid-3">
                  <Select
                    label="Report Status"
                    value={reportFilter.status}
                    onChange={(e) =>
                      setReportFilter((p) => ({
                        ...p,
                        status: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Reports" },
                      { value: "OPEN", label: "Open" },
                      { value: "UNDER_REVIEW", label: "Under Review" },
                      { value: "RESOLVED_VALID", label: "Resolved (Valid)" },
                      { value: "DISMISSED", label: "Dismissed" },
                    ]}
                  />
                  <Select
                    label="Reason"
                    value={reportFilter.reason}
                    onChange={(e) =>
                      setReportFilter((p) => ({
                        ...p,
                        reason: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Reasons" },
                      ...Object.entries(REPORT_REASON_LABELS).map(
                        ([value, label]) => ({ value, label })
                      ),
                    ]}
                  />
                  <Input
                    label="Search Reports"
                    placeholder="Title, donor, or details"
                    value={reportFilter.search}
                    onChange={(e) =>
                      setReportFilter((p) => ({
                        ...p,
                        search: e.target.value,
                        page: 1,
                      }))
                    }
                  />
                </div>

                {reports.length === 0 ? (
                  <p className="text-sm text-secondary">
                    No reported donations match your filters.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Donation Listing</th>
                          <th>Concern &amp; Details</th>
                          <th>Reported By</th>
                          <th>Status</th>
                          <th>Review</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reports.map((rep) => {
                          const rMeta =
                            REPORT_STATUS_META[rep.status] ||
                            REPORT_STATUS_META.OPEN;
                          return (
                            <tr key={rep.id}>
                              <td>
                                <strong>
                                  {rep.donation?.title || rep.donationId}
                                </strong>
                                <div className="text-xs text-muted">
                                  Batch Status: {rep.donation?.status}
                                </div>
                              </td>
                              <td>
                                <strong className="text-xs">
                                  {REPORT_REASON_LABELS[rep.reason] || rep.reason}
                                </strong>
                                <p className="text-xs text-secondary">
                                  {rep.details}
                                </p>
                              </td>
                              <td className="text-xs">
                                {rep.reporter?.fullName} ({rep.reporter?.role})
                              </td>
                              <td>
                                <Badge variant={rMeta.variant}>
                                  {rMeta.label}
                                </Badge>
                              </td>
                              <td>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setModalError("");
                                    setSelectedReport(rep);
                                    setReportNextStatus(
                                      rep.status === "OPEN"
                                        ? "RESOLVED_VALID"
                                        : rep.status
                                    );
                                    setReportNotes(rep.resolutionNotes || "");
                                    setReportCancelDonation(false);
                                  }}
                                >
                                  Review
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <PaginationBar
                  pagination={reportsPagination}
                  onPageChange={(page) =>
                    setReportFilter((p) => ({ ...p, page }))
                  }
                />
              </div>
            </SectionPanel>
          </section>

          {/* 4. Donations & Deliveries Records */}
          <section id="oversight-records" className="stack-md">
            <SectionPanel
              title="Donation Oversight Records"
              subtitle="Inspect preparation times, storage conditions, allergens, expiry deadlines, and active report counts."
            >
              <div className="stack-md">
                <div className="grid-2">
                  <Select
                    label="Donation Status"
                    value={donationFilter.status}
                    onChange={(e) =>
                      setDonationFilter((p) => ({
                        ...p,
                        status: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Statuses" },
                      { value: "AVAILABLE", label: "Available" },
                      { value: "REQUESTED", label: "Requested" },
                      { value: "ACCEPTED", label: "Accepted" },
                      { value: "ASSIGNED", label: "Assigned" },
                      { value: "IN_TRANSIT", label: "In Transit" },
                      { value: "DELIVERED", label: "Delivered" },
                      { value: "CANCELLED", label: "Cancelled" },
                      { value: "EXPIRED", label: "Expired" },
                    ]}
                  />
                  <Input
                    label="Search Donations"
                    placeholder="Title, donor, allergens"
                    value={donationFilter.search}
                    onChange={(e) =>
                      setDonationFilter((p) => ({
                        ...p,
                        search: e.target.value,
                        page: 1,
                      }))
                    }
                  />
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Batch</th>
                        <th>Donor</th>
                        <th>Safety &amp; Allergens</th>
                        <th>Expiry</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminDonations.map((d) => {
                        const sMeta = DONATION_STATUS_META[d.status] || {
                          label: d.status,
                          variant: "neutral",
                        };
                        return (
                          <tr key={d.id}>
                            <td>
                              <strong>{d.title}</strong>
                              <div className="text-xs text-muted">
                                {d.quantity} {d.quantityUnit} &middot;{" "}
                                {d.storageType}
                              </div>
                            </td>
                            <td className="text-xs">
                              {d.donorProfile?.organizationName || "Donor"}
                              <div>
                                <Badge variant="neutral">
                                  {d.donorProfile?.verificationStatus ||
                                    "PENDING"}
                                </Badge>
                              </div>
                            </td>
                            <td className="text-xs text-secondary">
                              Allergens: {d.allergens || "None declared"}
                              {d.openReportCount > 0 && (
                                <div>
                                  <Badge variant="terracotta">
                                    {d.openReportCount} Open Report(s)
                                  </Badge>
                                </div>
                              )}
                            </td>
                            <td className="text-xs">
                              {formatDateTime(d.expiresAt)}
                            </td>
                            <td>
                              <Badge variant={sMeta.variant}>{sMeta.label}</Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  pagination={donationsPagination}
                  onPageChange={(page) =>
                    setDonationFilter((p) => ({ ...p, page }))
                  }
                />
              </div>
            </SectionPanel>

            <SectionPanel
              title="Delivery Oversight Records"
              subtitle="Track delivery progress without exposing volunteer live GPS coordinates or handoff QR secrets."
            >
              <div className="stack-md">
                <div className="grid-2">
                  <Select
                    label="Delivery Status"
                    value={deliveryFilter.status}
                    onChange={(e) =>
                      setDeliveryFilter((p) => ({
                        ...p,
                        status: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "ALL", label: "All Deliveries" },
                      { value: "ACCEPTED", label: "Accepted" },
                      { value: "VOLUNTEER_ASSIGNED", label: "Volunteer Assigned" },
                      { value: "PICKUP_CONFIRMED", label: "Pickup Confirmed" },
                      { value: "IN_TRANSIT", label: "In Transit" },
                      { value: "DELIVERY_CONFIRMED", label: "Delivery Confirmed" },
                      { value: "CANCELLED", label: "Cancelled" },
                    ]}
                  />
                  <Input
                    label="Search Deliveries"
                    placeholder="Batch, donor, NGO, or courier"
                    value={deliveryFilter.search}
                    onChange={(e) =>
                      setDeliveryFilter((p) => ({
                        ...p,
                        search: e.target.value,
                        page: 1,
                      }))
                    }
                  />
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Donation Batch</th>
                        <th>Route Organizations</th>
                        <th>Courier</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminDeliveries.map((dv) => {
                        const dm = DELIVERY_STATUS_META[dv.status] || {
                          label: dv.status,
                          variant: "neutral",
                        };
                        return (
                          <tr key={dv.id}>
                            <td>
                              <strong>{dv.donationTitle}</strong>
                              <div className="text-xs text-muted">
                                {dv.estimatedDistanceKm !== null
                                  ? `${dv.estimatedDistanceKm} km`
                                  : "Distance N/A"}
                              </div>
                            </td>
                            <td className="text-xs">
                              {dv.donorOrganization} &rarr; {dv.ngoOrganization}
                            </td>
                            <td className="text-xs">
                              {dv.volunteerName || "Unassigned"}
                            </td>
                            <td>
                              <Badge variant={dm.variant}>{dm.label}</Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  pagination={deliveriesPagination}
                  onPageChange={(page) =>
                    setDeliveryFilter((p) => ({ ...p, page }))
                  }
                />
              </div>
            </SectionPanel>
          </section>

          {/* 5. Administrative Audit Logs */}
          <section id="audit-logs">
            <SectionPanel
              title="Administrator Audit Logs"
              subtitle="Chronological record of verification decisions, user suspensions, and safety moderation actions."
            >
              <div className="stack-md">
                <div className="grid-2">
                  <Select
                    label="Entity Type"
                    value={auditFilter.entityType}
                    onChange={(e) =>
                      setAuditFilter((p) => ({
                        ...p,
                        entityType: e.target.value,
                        page: 1,
                      }))
                    }
                    options={[
                      { value: "", label: "All Entity Types" },
                      { value: "NGO_PROFILE", label: "NGO Verifications" },
                      { value: "DONOR_PROFILE", label: "Donor Verifications" },
                      { value: "USER", label: "User Account Status" },
                      { value: "DONATION_REPORT", label: "Safety Reports" },
                    ]}
                  />
                  <Input
                    label="Search Audit Trail"
                    placeholder="Action name or summary"
                    value={auditFilter.search}
                    onChange={(e) =>
                      setAuditFilter((p) => ({
                        ...p,
                        search: e.target.value,
                        page: 1,
                      }))
                    }
                  />
                </div>

                {auditLogs.length === 0 ? (
                  <p className="text-sm text-secondary">
                    No audit log entries match the current filters.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Timestamp</th>
                          <th>Admin Actor</th>
                          <th>Action</th>
                          <th>Summary</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="text-xs">
                              {formatDateTime(log.createdAt)}
                            </td>
                            <td className="text-xs">
                              {log.actor?.fullName || "Admin"}
                            </td>
                            <td>
                              <Badge variant="neutral">{log.action}</Badge>
                            </td>
                            <td className="text-xs text-secondary">
                              {log.summary}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <PaginationBar
                  pagination={auditPagination}
                  onPageChange={(page) =>
                    setAuditFilter((p) => ({ ...p, page }))
                  }
                />
              </div>
            </SectionPanel>
          </section>

          {/* Modal 1: Verify / Reject NGO or Donor */}
          <Modal
            isOpen={Boolean(selectedVerif)}
            onClose={() => {
              setModalError("");
              setSelectedVerif(null);
            }}
            title={`Review ${selectedVerif?.targetType || ""} Verification`}
            subtitle={selectedVerif?.organizationName}
            footer={
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setModalError("");
                    setSelectedVerif(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="admin-verif-form"
                  variant="primary"
                  disabled={busyModal}
                >
                  {busyModal ? "Saving..." : "Save Decision"}
                </Button>
              </>
            }
          >
            {selectedVerif && (
              <form
                id="admin-verif-form"
                onSubmit={handleSaveVerification}
                className="form-stack"
              >
                {modalError && (
                  <div className="alert-banner alert-banner--terracotta" role="alert">
                    <p className="text-sm text-secondary">{modalError}</p>
                  </div>
                )}
                <div className="text-sm stack-sm">
                  <div>
                    <strong>Credential ID:</strong>{" "}
                    {selectedVerif.credentialLabel}
                  </div>
                  <div>
                    <strong>Scope:</strong> {selectedVerif.serviceScope}
                  </div>
                </div>
                <Select
                  label="Verification Decision"
                  value={verifDecision}
                  onChange={(e) => setVerifDecision(e.target.value)}
                  options={[
                    { value: "VERIFIED", label: "Approve (VERIFIED)" },
                    { value: "REJECTED", label: "Reject (REJECTED)" },
                    { value: "PENDING", label: "Keep / Reset PENDING" },
                  ]}
                />
                <Textarea
                  label="Verification Notes"
                  rows={3}
                  placeholder="Document inspection result or compliance reason"
                  value={verifNotes}
                  onChange={(e) => setVerifNotes(e.target.value)}
                />
              </form>
            )}
          </Modal>

          {/* Modal 2: Suspend / Reactivate User */}
          <Modal
            isOpen={Boolean(selectedUserTarget)}
            onClose={() => {
              setModalError("");
              setSelectedUserTarget(null);
            }}
            title="Update User Account Status"
            subtitle={selectedUserTarget?.fullName}
            footer={
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setModalError("");
                    setSelectedUserTarget(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="admin-user-status-form"
                  variant={
                    userNextStatus === "ACTIVE" ? "primary" : "terracotta"
                  }
                  disabled={busyModal}
                >
                  {busyModal ? "Updating..." : `Confirm ${userNextStatus}`}
                </Button>
              </>
            }
          >
            {selectedUserTarget && (
              <form
                id="admin-user-status-form"
                onSubmit={handleSaveUserStatus}
                className="form-stack"
              >
                {modalError && (
                  <div className="alert-banner alert-banner--terracotta" role="alert">
                    <p className="text-sm text-secondary">{modalError}</p>
                  </div>
                )}
                <Select
                  label="Target Account Status"
                  value={userNextStatus}
                  onChange={(e) => setUserNextStatus(e.target.value)}
                  options={[
                    { value: "SUSPENDED", label: "SUSPENDED" },
                    { value: "ACTIVE", label: "ACTIVE" },
                    { value: "INACTIVE", label: "INACTIVE" },
                  ]}
                />
                <Textarea
                  label="Audit Reason (Optional)"
                  rows={2}
                  placeholder="Policy reason recorded in audit log"
                  value={userReason}
                  onChange={(e) => setUserReason(e.target.value)}
                />
              </form>
            )}
          </Modal>

          {/* Modal 3: Review Reported Donation */}
          <Modal
            isOpen={Boolean(selectedReport)}
            onClose={() => {
              setModalError("");
              setSelectedReport(null);
            }}
            title="Review Reported Donation"
            subtitle={selectedReport?.donation?.title}
            footer={
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setModalError("");
                    setSelectedReport(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="admin-report-form"
                  variant="primary"
                  disabled={busyModal}
                >
                  {busyModal ? "Recording..." : "Submit Review"}
                </Button>
              </>
            }
          >
            {selectedReport && (
              <form
                id="admin-report-form"
                onSubmit={handleSaveReportReview}
                className="form-stack"
              >
                {modalError && (
                  <div className="alert-banner alert-banner--terracotta" role="alert">
                    <p className="text-sm text-secondary">{modalError}</p>
                  </div>
                )}
                <div className="alert-banner alert-banner--terracotta">
                  <strong className="text-xs">
                    {REPORT_REASON_LABELS[selectedReport.reason] ||
                      selectedReport.reason}
                  </strong>
                  <p className="text-xs text-secondary">
                    {selectedReport.details}
                  </p>
                </div>
                <Select
                  label="Review Outcome"
                  value={reportNextStatus}
                  onChange={(e) => setReportNextStatus(e.target.value)}
                  options={[
                    { value: "RESOLVED_VALID", label: "Resolved Valid" },
                    { value: "UNDER_REVIEW", label: "Keep Under Review" },
                    { value: "DISMISSED", label: "Dismiss Report" },
                  ]}
                />
                <Textarea
                  label="Resolution Notes (Recorded in Audit Log)"
                  required
                  rows={3}
                  placeholder="Describe safety findings and action taken"
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                />
                <Checkbox
                  label="Cancel this donation listing and halt open delivery immediately"
                  checked={reportCancelDonation}
                  onChange={(e) =>
                    setReportCancelDonation(e.target.checked)
                  }
                />
              </form>
            )}
          </Modal>
        </>
      )}
    </DashboardLayout>
  );
}
