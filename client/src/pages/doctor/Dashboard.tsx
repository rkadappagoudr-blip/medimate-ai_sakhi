import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Stethoscope, Calendar, Clock, Users, Check, X, MapPin, Video, TrendingUp, BarChart2, CheckCircle2, Phone, ArrowRight, Play, UserCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';

export const DoctorDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [attendanceStats, setAttendanceStats] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState('');

  const loadData = () => {
    setIsLoading(true);
    Promise.all([
      api.getAppointments(),
      api.getDoctorQueue(),
      api.getDoctorAttendanceStats(),
    ])
      .then(([apptRes, queueRes, statsRes]) => {
        if (apptRes.success && apptRes.data) setAppointments(apptRes.data);
        if (queueRes.success && queueRes.data) setQueue(queueRes.data);
        if (statsRes.success && statsRes.data) setAttendanceStats(statsRes.data);
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRespond = async (id: string, action: 'accept' | 'reject', reason?: string) => {
    try {
      const res = await api.respondToAppointment(id, action, reason);
      setActionMessage(res.message || `Appointment ${action === 'accept' ? 'confirmed' : 'declined'} successfully!`);
      loadData();
      setTimeout(() => setActionMessage(''), 4000);
    } catch (err: any) {
      alert(err.message || 'Failed to update appointment');
    }
  };

  const handleStartConsultation = (appointmentId: string, patientId: string, isOnline: boolean) => {
    const isDemo = appointmentId.startsWith('demo-');
    const queryParams = isDemo
      ? `?mode=${isOnline ? 'online' : 'offline'}`
      : `?appointmentId=${appointmentId}&patientId=${patientId}&mode=${isOnline ? 'online' : 'offline'}`;
    if (!isOnline) {
      setActionMessage(`Patient called to consultation cabin. Consultation initiated.`);
      setTimeout(() => setActionMessage(''), 4000);
    }
    navigate(`/doctor/consultations${queryParams}`);
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const pendingAppointments = appointments.filter(a => a.status === 'pending');
  const todayAppointments = appointments.filter(a => a.date === todayStr && a.status === 'confirmed');

  const onlineQueueCount = queue.filter(q => q.isOnline).length;
  const offlineQueueCount = queue.filter(q => !q.isOnline).length;
  const maxAttendance = Math.max(...attendanceStats.map(s => s.totalAttended), 18);
  const totalAttendedWeek = attendanceStats.reduce((acc, curr) => acc + curr.totalAttended, 0);

  return (
    <div className="space-y-8 animate-fade-in text-[#26364A]">
      {/* Doctor Header Banner */}
      <div className="bg-gradient-to-r from-[#1E2B3B] via-[#1565C0] to-[#1976D2] rounded-3xl p-6 md:p-8 text-white shadow-[0_8px_30px_rgba(25,118,210,0.18)] border border-white/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative overflow-hidden">
        {/* Subtle decorative stethoscope watermark */}
        <div className="absolute -right-8 -bottom-8 opacity-10 pointer-events-none">
          <Stethoscope className="w-52 h-52 text-white" />
        </div>

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/15 text-white text-xs font-bold mb-2.5 backdrop-blur-md border border-white/20">
            <Stethoscope className="w-3.5 h-3.5 text-[#80CBC4]" />
            Verified Physician Clinical Portal • Karnataka Medical Council
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight font-display">
            {user?.fullName || 'Dr. Specialist'}
          </h1>
          <p className="text-xs md:text-sm text-blue-100 mt-1 font-medium">
            You have <span className="font-bold text-white underline decoration-[#80CBC4] decoration-2">{todayAppointments.length} patient consultations</span> scheduled for today.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => navigate('/doctor/consultations')}
          icon={<Stethoscope className="w-4 h-4" />}
          className="relative z-10 bg-[#26A69A] hover:bg-[#00897B] text-white font-bold"
        >
          Consultation Room
        </Button>
      </div>

      {actionMessage && (
        <div className="flex items-center gap-2 p-4 bg-[#E8F5E9] border border-[#C8E6C9] text-[#2E7D32] text-xs font-bold rounded-2xl shadow-xs animate-fade-in">
          <Check className="w-5 h-5 text-[#2E7D32]" />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* Pending Appointment Requests Section (Doctor Review & Decision) */}
      <Card className="border-amber-200 bg-gradient-to-r from-amber-50/50 via-white to-white shadow-[0_4px_24px_rgba(217,119,6,0.06)]">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-amber-100">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-100 text-amber-800 border border-amber-200">
              <Calendar className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#26364A] flex items-center gap-2 font-display">
                Pending Patient Consultation Requests ({pendingAppointments.length})
              </h3>
              <p className="text-xs text-[#546E7A] font-medium">
                Accept or reject appointments. Notifications are automatically dispatched to the patient and their authorized caregivers.
              </p>
            </div>
          </div>
        </div>

        {pendingAppointments.length === 0 ? (
          <div className="text-center py-8 text-xs font-semibold text-[#546E7A] bg-[#F4F9FD] rounded-2xl border border-[#D7EBFB]">
            ✓ No pending appointment requests waiting for review. All patient bookings are up-to-date!
          </div>
        ) : (
          <div className="space-y-3">
            {pendingAppointments.map(appt => (
              <div
                key={appt.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border border-amber-200 bg-white hover:shadow-xs transition-all gap-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-[#26364A]">{appt.patientName || 'Patient'}</span>
                    <Badge variant="warning">Awaiting Your Approval</Badge>
                    <span className="text-xs text-[#546E7A] capitalize font-medium">• {appt.consultationType}</span>
                  </div>
                  <div className="text-xs text-[#546E7A] mt-1 flex items-center gap-3">
                    <span className="flex items-center gap-1 font-bold text-[#1976D2]">
                      <Clock className="w-3.5 h-3.5 text-[#26A69A]" /> {appt.date} at {appt.timeSlot}
                    </span>
                    {appt.patientPhone && <span>Contact: {appt.patientPhone}</span>}
                  </div>
                  {appt.symptoms && (
                    <div className="text-xs text-[#26364A] mt-2 p-2.5 bg-[#F4F9FD] rounded-xl border border-[#D7EBFB]">
                      <span className="font-bold text-[#1976D2]">Symptoms: </span>
                      {appt.symptoms}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    onClick={() => handleRespond(appt.id, 'accept')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2E7D32] hover:bg-[#1b5e20] text-white text-xs font-bold shadow-xs active:scale-95 transition-all"
                  >
                    <Check className="w-3.5 h-3.5" /> Accept Appointment
                  </button>
                  <button
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold transition-colors"
                    onClick={() => {
                      const reason = window.prompt('Optional reason for declining appointment:');
                      if (reason === null) return;
                      handleRespond(appt.id, 'reject', reason.trim() || undefined);
                    }}
                  >
                    <X className="w-3.5 h-3.5" /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Consultation Patient Queue (Online vs Offline Status) */}
      <Card className="border-[#D7EBFB] shadow-[0_4px_24px_rgba(25,118,210,0.06)] bg-white overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-[#EDF6FD]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB]">
              <Users className="w-5 h-5 text-[#26A69A]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-[#26364A] font-display">
                  Active Patient Consultation Queue ({queue.length} Waiting)
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-[#E0F2F1] text-[#00796B] text-[10px] font-bold border border-[#B2DFDB]">
                  Live Queue
                </span>
              </div>
              <p className="text-xs text-[#546E7A] font-medium">
                Real-time patient triage indicating online telehealth vs offline in-clinic consultations.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 text-xs font-bold">
              <Video className="w-3.5 h-3.5 text-purple-600" /> {onlineQueueCount} Online
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" /> {offlineQueueCount} In-Clinic Offline
            </span>
          </div>
        </div>

        {queue.length === 0 ? (
          <div className="text-center py-10 text-xs font-semibold text-[#546E7A] bg-[#F4F9FD] rounded-2xl border border-[#D7EBFB]">
            All patient consultation queues are clear. No pending patients in line.
          </div>
        ) : (
          <div className="space-y-3">
            {queue.map((item, idx) => (
              <div
                key={item.appointmentId || idx}
                className="flex flex-col md:flex-row md:items-center justify-between p-4 rounded-2xl border border-[#D7EBFB] bg-gradient-to-r from-white via-white to-[#F4F9FD] hover:border-[#1976D2] hover:shadow-xs transition-all gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#EDF6FD] text-[#0D47A1] font-black flex items-center justify-center text-sm border border-[#D7EBFB] shrink-0">
                    #{idx + 1}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-[#26364A]">{item.patientName}</span>
                      {item.isOnline ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-bold">
                          <Video className="w-3 h-3 text-purple-600" /> Online Video Consultation
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                          <MapPin className="w-3 h-3 text-emerald-600" /> Offline / In-Clinic Consultation
                        </span>
                      )}
                      <span className="text-[11px] text-[#546E7A]">Blood Group: {item.bloodGroup}</span>
                    </div>

                    <div className="text-xs text-[#546E7A] mt-1 flex flex-wrap items-center gap-3">
                      <span className="flex items-center gap-1 font-bold text-[#1976D2]">
                        <Clock className="w-3.5 h-3.5 text-[#26A69A]" /> Slot: {item.timeSlot}
                      </span>
                      <span>📞 {item.patientPhone}</span>
                    </div>

                    {item.symptoms && (
                      <p className="text-xs text-[#26364A] mt-1.5 p-2 rounded-xl bg-white border border-[#D7EBFB] font-medium">
                        <strong className="text-[#1976D2]">Chief Complaint:</strong> {item.symptoms}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                  <Button
                    size="sm"
                    variant="primary"
                    className={item.isOnline ? 'bg-[#1976D2] hover:bg-[#1565C0] text-xs font-bold' : 'bg-[#26A69A] hover:bg-[#00897B] text-xs font-bold'}
                    onClick={() => handleStartConsultation(item.appointmentId, item.patientId, item.isOnline)}
                    icon={item.isOnline ? <Video className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  >
                    {item.isOnline ? 'Start Video Call' : 'Call into Cabin'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Attended Patients in Previous Days Graph / Chart (with Date) */}
      <Card className="border-[#D7EBFB] shadow-[0_4px_24px_rgba(25,118,210,0.06)] bg-white p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-3 border-b border-[#EDF6FD]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#EDF6FD] text-[#0D47A1] border border-[#D7EBFB]">
              <TrendingUp className="w-5 h-5 text-[#1976D2]" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#26364A] font-display">
                Attended Patients History (Previous Days with Date)
              </h3>
              <p className="text-xs text-[#546E7A] font-medium">
                Daily clinical volume tracking attended patient consultations over the past week.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#F4F9FD] border border-[#D7EBFB] text-xs font-bold text-[#0D47A1]">
              <span className="w-2 h-2 rounded-full bg-[#1976D2]"></span> 7-Day Total: {totalAttendedWeek} Attended
            </div>
          </div>
        </div>

        {/* Visual Chart Container */}
        <div className="pt-4">
          <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-56 pb-2 border-b border-[#EDF6FD]">
            {attendanceStats.map((stat, idx) => {
              const heightPercent = Math.max(Math.round((stat.totalAttended / maxAttendance) * 100), 15);
              return (
                <div key={idx} className="flex flex-col items-center h-full justify-end group relative">
                  {/* Tooltip on Hover */}
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-12 bg-[#26364A] text-white text-[11px] font-bold px-2.5 py-1 rounded-xl shadow-lg pointer-events-none z-20 whitespace-nowrap">
                    {stat.label}: {stat.totalAttended} Patients ({stat.online} Online, {stat.offline} Offline)
                  </div>

                  {/* Attendance Count Label */}
                  <span className="text-xs font-black text-[#1976D2] mb-1.5">{stat.totalAttended}</span>

                  {/* Bar Graphic */}
                  <div
                    className="w-full max-w-[48px] rounded-2xl bg-gradient-to-t from-[#1976D2] to-[#26A69A] shadow-xs group-hover:brightness-110 transition-all flex flex-col justify-end overflow-hidden"
                    style={{ height: `${heightPercent}%` }}
                  >
                    {/* Visual Online vs Offline segment indicator */}
                    <div
                      className="w-full bg-[#26A69A] border-b border-white/30"
                      style={{ height: `${stat.totalAttended > 0 ? Math.round((stat.online / stat.totalAttended) * 100) : 0}%` }}
                      title={`${stat.online} Online`}
                    />
                  </div>

                  {/* Date Label */}
                  <div className="mt-3 text-center">
                    <span className="text-[11px] font-black text-[#26364A] block">{stat.label.split(',')[0]}</span>
                    <span className="text-[10px] text-[#546E7A] font-semibold block">{stat.date.slice(5)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Chart Legend */}
          <div className="flex items-center justify-center gap-6 mt-4 text-xs font-bold text-[#546E7A]">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#26A69A]"></span>
              <span>Online Telehealth Consultations</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#1976D2]"></span>
              <span>In-Clinic Offline Consultations</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Stats row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 border-[#D7EBFB]">
          <div className="text-xs font-bold text-[#546E7A] uppercase tracking-wider">Today's Patients</div>
          <div className="text-3xl font-black text-[#26364A] mt-1 font-display">{todayAppointments.length}</div>
        </Card>
        <Card className="p-5 border-[#D7EBFB]">
          <div className="text-xs font-bold text-[#546E7A] uppercase tracking-wider">Total Consultations</div>
          <div className="text-3xl font-black text-[#1976D2] mt-1 font-display">{appointments.length}</div>
        </Card>
        <Card className="p-5 border-[#D7EBFB]">
          <div className="text-xs font-bold text-[#546E7A] uppercase tracking-wider">Telemedicine Status</div>
          <div className="text-base font-bold text-[#2E7D32] mt-1 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2E7D32] animate-pulse" /> Verified & Available Online
          </div>
        </Card>
      </div>

      {/* Today's Schedule */}
      <Card>
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-midnight-100">
          <h3 className="text-base font-bold text-midnight-950 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-teal-600" /> Consultations & Appointments Today
          </h3>
        </div>

        {todayAppointments.length === 0 ? (
          <div className="text-center py-10 text-xs text-midnight-500">
            No patient appointments scheduled for today.
          </div>
        ) : (
          <div className="space-y-3">
            {todayAppointments.map(appt => (
              <div
                key={appt.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border border-midnight-100 bg-midnight-50/40 hover:bg-white transition-all gap-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-midnight-950">{appt.patientName || 'Patient'}</span>
                    <Badge variant={appt.consultationType === 'online' ? 'info' : 'neutral'}>
                      {appt.consultationType === 'online' ? 'Video Consult' : 'In-Person'}
                    </Badge>
                  </div>
                  <div className="text-xs text-midnight-500 mt-1 flex items-center gap-3">
                    <span className="flex items-center gap-1 font-semibold text-midnight-800">
                      <Clock className="w-3.5 h-3.5 text-teal-600" /> {appt.timeSlot}
                    </span>
                    {appt.patientPhone && <span>Phone: {appt.patientPhone}</span>}
                  </div>
                  {appt.symptoms && (
                    <div className="text-xs text-midnight-600 mt-1.5 italic">
                      "Symptoms: {appt.symptoms}"
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => navigate(`/doctor/consultations?appointmentId=${appt.id}&patientId=${appt.patientId}`)}
                  >
                    Start Consultation
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

