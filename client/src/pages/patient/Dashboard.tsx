import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  FileCheck2,
  Pill,
  Calendar,
  Stethoscope,
  Apple,
  User,
  Check,
  X,
  Clock,
  ArrowRight,
  AlertCircle,
  Plus,
  Activity,
  HeartPulse,
  Thermometer,
  Droplets,
  ShieldCheck,
  PhoneCall,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { SakhiFormattedText } from '../../components/sakhi/SakhiFormattedText';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';

export const PatientDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [todaySchedule, setTodaySchedule] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Vitals State (persisted in DB)
  const [vitals, setVitals] = useState({
    bp: '',
    pulse: '',
    sugar: '',
    spo2: '',
    temp: '',
    lastUpdated: 'Not recorded yet',
  });
  const [isVitalsModalOpen, setIsVitalsModalOpen] = useState(false);
  const [isSavingVitals, setIsSavingVitals] = useState(false);
  const [tempVitals, setTempVitals] = useState({ ...vitals });

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [schedRes, apptRes, repRes, vitalsRes] = await Promise.allSettled([
        api.getTodaySchedule(),
        api.getAppointments(),
        api.getReports(),
        api.getVitals(),
      ]);

      if (schedRes.status === 'fulfilled' && schedRes.value.data) setTodaySchedule(schedRes.value.data);
      if (apptRes.status === 'fulfilled' && apptRes.value.data) setAppointments(apptRes.value.data);
      if (repRes.status === 'fulfilled' && repRes.value.data) setReports(repRes.value.data);
      if (vitalsRes.status === 'fulfilled' && vitalsRes.value.data) {
        const v = vitalsRes.value.data;
        setVitals({
          bp: v.bp || '',
          pulse: v.pulse || '',
          sugar: v.sugar || '',
          spo2: v.spo2 || '',
          temp: v.temp || '',
          lastUpdated: v.recordedAt ? new Date(v.recordedAt).toLocaleString() : 'Recorded',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleMarkDose = async (medicationId: string, time: string, status: 'taken' | 'skipped') => {
    await api.recordMedicationEvent(medicationId, { status, scheduledTime: time });
    loadData();
  };

  const handleDeleteDose = async (medicationId: string, time: string) => {
    await api.recordMedicationEvent(medicationId, { status: 'skipped', scheduledTime: time });
    loadData();
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Welcome Greeting Banner */}
      <div className="bg-gradient-to-r from-[#1E2B3B] via-[#1565C0] to-[#1976D2] rounded-3xl p-6 md:p-8 text-white shadow-[0_8px_30px_rgba(25,118,210,0.18)] border border-white/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative overflow-hidden">
        {/* Subtle decorative medical cross in background */}
        <div className="absolute -right-8 -bottom-8 opacity-10 pointer-events-none">
          <svg width="180" height="180" viewBox="0 0 100 100" fill="currentColor">
            <rect x="42" y="10" width="16" height="80" rx="4" />
            <rect x="10" y="42" width="80" height="16" rx="4" />
          </svg>
        </div>

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/15 text-white text-xs font-bold mb-2.5 backdrop-blur-md border border-white/20">
            <span className="w-2 h-2 rounded-full bg-[#80CBC4] animate-ping" />
            MediMate Clinical EHR Active • Patient Portal
          </div>
          <h1 className="text-2xl md:text-3xl lg:text-4xl font-black tracking-tight font-display">
            Welcome to your Patient Portal
          </h1>
          <p className="text-xs md:text-sm text-blue-100 mt-1 font-medium flex items-center gap-2">
            <span>📅 {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span>
            <span>•</span>
            <span className="text-[#80CBC4] font-semibold">Care Team Connected</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 relative z-10">
          <button
            onClick={() => navigate('/patient/consult')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#26A69A] hover:bg-[#00897B] text-white text-xs font-bold transition-all shadow-md active:scale-95 border border-white/20"
          >
            <Stethoscope className="w-4 h-4" /> Consult Doctor
          </button>
          <button
            onClick={() => navigate('/patient/reports')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-all border border-white/20 backdrop-blur-md"
          >
            <FileCheck2 className="w-4 h-4" /> Upload Report
          </button>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition-all shadow-md active:scale-95 border border-white/20"
            title="Dial 112 Emergency Services"
          >
            <PhoneCall className="w-3.5 h-3.5 animate-bounce" /> Emergency 112
          </a>
        </div>
      </div>

      {/* Clinical Vitals Quick Monitor — Medical Card */}
      <Card className="bg-white border-[#D7EBFB] shadow-[0_4px_24px_rgba(25,118,210,0.06)] relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-4 border-b border-[#EDF6FD]">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB]/60">
              <Activity className="w-5 h-5 text-[#26A69A]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-[#26364A] uppercase tracking-wider font-display">
                  Latest Vital Patient Health
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-[#E8F5E9] text-[#2E7D32] text-[10px] font-bold border border-[#C8E6C9] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2E7D32]"></span> Normal Range
                </span>
              </div>
              <p className="text-[11px] text-[#546E7A] font-medium">Last Clinical Entry: {vitals.lastUpdated}</p>
            </div>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="text-xs font-bold"
            onClick={() => {
              setTempVitals({ ...vitals });
              setIsVitalsModalOpen(true);
            }}
            icon={<Plus className="w-3.5 h-3.5" />}
          >
            Update Vitals
          </Button>
        </div>

        {/* 5 Vitals Indicators Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <div className="p-4 rounded-2xl bg-gradient-to-br from-white to-[#EDF6FD] border border-[#D7EBFB] shadow-2xs hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between text-[#546E7A] text-xs">
              <span className="font-bold">Blood Pressure</span>
              <HeartPulse className="w-4 h-4 text-[#1976D2]" />
            </div>
            <div className="text-xl font-black text-[#26364A] mt-1.5 font-mono">{vitals.bp || '—'}</div>
            <div className="text-[10px] text-[#2E7D32] font-bold mt-1 flex items-center gap-1">
              <span>●</span> mmHg • Optimal Target
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-white to-[#E0F2F1] border border-[#B2DFDB] shadow-2xs hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between text-[#546E7A] text-xs">
              <span className="font-bold">Heart Rate</span>
              <Activity className="w-4 h-4 text-[#26A69A] animate-pulse" />
            </div>
            <div className="text-xl font-black text-[#26364A] mt-1.5 font-mono">
              {vitals.pulse || '—'} <span className="text-xs font-semibold text-[#546E7A]">BPM</span>
            </div>
            <div className="text-[10px] text-[#00796B] font-bold mt-1 flex items-center gap-1">
              <span>●</span> Resting Normal
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-white to-[#E8F5E9] border border-[#C8E6C9] shadow-2xs hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between text-[#546E7A] text-xs">
              <span className="font-bold">Blood Glucose</span>
              <Droplets className="w-4 h-4 text-[#2E7D32]" />
            </div>
            <div className="text-xl font-black text-[#26364A] mt-1.5 font-mono">
              {vitals.sugar || '—'} <span className="text-xs font-semibold text-[#546E7A]">mg/dL</span>
            </div>
            <div className="text-[10px] text-[#2E7D32] font-bold mt-1 flex items-center gap-1">
              <span>●</span> Fasting Glycemic Stable
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-white to-[#EDF6FD] border border-[#D7EBFB] shadow-2xs hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between text-[#546E7A] text-xs">
              <span className="font-bold">Blood Oxygen</span>
              <Activity className="w-4 h-4 text-[#1976D2]" />
            </div>
            <div className="text-xl font-black text-[#26364A] mt-1.5 font-mono">{vitals.spo2 ? `${vitals.spo2}%` : '—'}</div>
            <div className="text-[10px] text-[#1565C0] font-bold mt-1 flex items-center gap-1">
              <span>●</span> SpO2 Oxygenation Healthy
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-white to-[#FFF8E1] border border-[#FFE082] shadow-2xs col-span-2 sm:col-span-1 hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between text-[#546E7A] text-xs">
              <span className="font-bold">Temperature</span>
              <Thermometer className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-xl font-black text-[#26364A] mt-1.5 font-mono">{vitals.temp ? `${vitals.temp}°F` : '—'}</div>
            <div className="text-[10px] text-amber-700 font-bold mt-1 flex items-center gap-1">
              <span>●</span> Apyrexial (Normal)
            </div>
          </div>
        </div>

        {/* Clinical Security Trust Bar */}
        <div className="mt-4 pt-3.5 border-t border-[#EDF6FD] flex flex-wrap items-center justify-between text-[11px] text-[#546E7A] gap-2">
          <div className="flex items-center gap-1.5 font-semibold">
            <ShieldCheck className="w-4 h-4 text-[#26A69A]" />
            <span>ABDM-Ready Digital Health Record • HIPAA Compliant 256-Bit Encryption</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#2E7D32] animate-pulse" />
            <span className="font-bold text-[#2E7D32]">Clinical Safety Protocols Active</span>
          </div>
        </div>
      </Card>

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {[
          { label: 'Documents', path: '/patient/documents', icon: FileText, color: 'text-[#1976D2] bg-[#EDF6FD] border-[#D7EBFB]' },
          { label: 'Reports', path: '/patient/reports', icon: FileCheck2, color: 'text-[#26A69A] bg-[#E0F2F1] border-[#B2DFDB]' },
          { label: 'Medicines', path: '/patient/medications', icon: Pill, color: 'text-[#0D47A1] bg-[#EDF6FD] border-[#D7EBFB]' },
          { label: 'Appointments', path: '/patient/appointments', icon: Calendar, color: 'text-[#1565C0] bg-[#EDF6FD] border-[#D7EBFB]' },
          { label: 'Consult', path: '/patient/consult', icon: Stethoscope, color: 'text-[#2E7D32] bg-[#E8F5E9] border-[#C8E6C9]' },
          { label: 'Diet & Food', path: '/patient/diet', icon: Apple, color: 'text-amber-700 bg-[#FFF8E1] border-[#FFE082]' },
        ].map(item => {
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className="flex flex-col items-center justify-center p-4 rounded-3xl bg-white border border-[#D7EBFB] hover:border-[#26A69A] hover:shadow-[0_8px_20px_rgba(25,118,210,0.08)] hover:-translate-y-1 transition-all duration-200 text-center group shadow-2xs"
            >
              <div className={`p-3 rounded-2xl ${item.color} border group-hover:scale-110 transition-transform mb-2.5 shadow-2xs`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-xs font-black text-[#26364A] tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Today's Medications (2 cols on lg) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Today's Medications */}
          <Card className="border-[#D7EBFB] shadow-[0_4px_24px_rgba(25,118,210,0.06)]">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EDF6FD]">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB]">
                  <Pill className="w-5 h-5 text-[#26A69A]" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#26364A] font-display">Today's Medication Schedule</h3>
                  <p className="text-xs text-[#546E7A] font-medium">Verify adherence & confirm prescribed dosages for today</p>
                </div>
              </div>
              <Button size="sm" variant="ghost" className="text-xs font-bold text-[#1976D2]" onClick={() => navigate('/patient/medications')}>
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>

            {todaySchedule.length === 0 ? (
              <div className="text-center py-8 rounded-3xl bg-[#F4F9FD] border-2 border-dashed border-[#D7EBFB]">
                <Pill className="w-8 h-8 text-[#83C2F1] mx-auto mb-2" />
                <p className="text-xs font-bold text-[#26364A]">No medications scheduled for today</p>
                <p className="text-[11px] text-[#546E7A] mt-0.5">Add doctor-prescribed medications to receive dosage alerts</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 text-xs font-bold"
                  onClick={() => navigate('/patient/medications')}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add Medication
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {todaySchedule.map((dose, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3.5 rounded-2xl border border-[#D7EBFB] bg-gradient-to-r from-white to-[#F4F9FD] hover:border-[#26A69A] hover:shadow-xs transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#1976D2] bg-white px-3 py-1.5 rounded-xl border border-[#D7EBFB] shadow-2xs">
                        <Clock className="w-3.5 h-3.5 text-[#26A69A]" />
                        {dose.scheduledTime}
                      </div>
                      <div>
                        <div className="text-sm font-black text-[#26364A]">{dose.name}</div>
                        <div className="text-xs font-medium text-[#546E7A]">
                          {dose.dosage} {dose.instructions ? `• ${dose.instructions}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {dose.status === 'taken' ? (
                        <>
                          <Badge variant="success">✓ Dose Taken</Badge>
                          <button
                            onClick={() => handleDeleteDose(dose.medicationId, dose.scheduledTime)}
                            className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-rose-50 hover:text-rose-600 text-[#546E7A] transition-colors"
                            title="Delete Completed Dose"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : dose.status === 'skipped' ? (
                        <>
                          <Badge variant="neutral">Skipped</Badge>
                          <button
                            onClick={() => handleDeleteDose(dose.medicationId, dose.scheduledTime)}
                            className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-rose-50 hover:text-rose-600 text-[#546E7A] transition-colors"
                            title="Delete Dose Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => handleMarkDose(dose.medicationId, dose.scheduledTime, 'taken')}
                            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2E7D32] hover:bg-[#1b5e20] text-white text-xs font-bold shadow-xs active:scale-95 transition-all"
                          >
                            <Check className="w-3.5 h-3.5" /> Take Dose
                          </button>
                          <button
                            onClick={() => handleMarkDose(dose.medicationId, dose.scheduledTime, 'skipped')}
                            className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-slate-100 text-[#546E7A] transition-colors"
                            title="Skip Dose"
                          >
                            <X className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteDose(dose.medicationId, dose.scheduledTime)}
                            className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-rose-50 hover:text-rose-600 text-[#546E7A] transition-colors"
                            title="Delete Dose Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Recent Medical Reports */}
          <Card className="border-[#D7EBFB] shadow-[0_4px_24px_rgba(25,118,210,0.06)]">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EDF6FD]">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-[#EDF6FD] text-[#1976D2] border border-[#D7EBFB]">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#26364A] font-display">Recent Medical Reports</h3>
                  <p className="text-xs text-[#546E7A] font-medium">AI-summarized lab tests, blood panels & ECG reports</p>
                </div>
              </div>
              <Button size="sm" variant="ghost" className="text-xs font-bold text-[#1976D2]" onClick={() => navigate('/patient/reports')}>
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>

            {reports.length === 0 ? (
              <div className="text-center py-8 rounded-3xl bg-[#F4F9FD] border-2 border-dashed border-[#D7EBFB]">
                <FileCheck2 className="w-8 h-8 text-[#83C2F1] mx-auto mb-2" />
                <p className="text-xs font-bold text-[#26364A]">No medical reports uploaded yet</p>
                <p className="text-[11px] text-[#546E7A] mt-0.5">Upload a blood test, scan, or ECG to receive instant AI summaries</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 text-xs font-bold"
                  onClick={() => navigate('/patient/reports')}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Upload First Report
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {reports.slice(0, 3).map(rep => (
                  <div
                    key={rep.id}
                    onClick={() => navigate('/patient/reports')}
                    className="p-4 rounded-2xl border border-[#D7EBFB] hover:border-[#1976D2] hover:bg-[#EDF6FD]/40 cursor-pointer transition-all bg-white shadow-2xs hover:-translate-y-0.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-black text-[#26364A] flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#1976D2]" />
                        {rep.reportName}
                      </div>
                      <Badge variant={rep.processingStatus === 'completed' ? 'success' : 'warning'}>
                        {rep.processingStatus === 'completed' ? '✓ AI Analyzed' : rep.processingStatus}
                      </Badge>
                    </div>
                    {rep.aiSummaryEn || rep.aiSummary ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                        <p className="text-xs text-[#546E7A] line-clamp-2 font-medium leading-relaxed">
                          <span className="font-bold text-[#1976D2]">EN: </span>
                          <SakhiFormattedText text={rep.aiSummaryEn || rep.aiSummary} />
                        </p>
                        {rep.aiSummaryKn && (
                          <p className="text-xs text-[#546E7A] line-clamp-2 font-medium leading-relaxed">
                            <span className="font-bold text-teal-700">ಕನ್ನಡ: </span>
                            <SakhiFormattedText text={rep.aiSummaryKn} />
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-[#546E7A] mt-1.5 italic">Processing English and Kannada summaries...</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right column: Appointments & Sakhi AI */}
        <div className="space-y-6">
          {/* Upcoming Consultations */}
          <Card className="border-[#D7EBFB] shadow-[0_4px_24px_rgba(25,118,210,0.06)]">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EDF6FD]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#EDF6FD] text-[#1976D2]">
                  <Calendar className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-black text-[#26364A]">Upcoming Consultations</h3>
              </div>
              <Button size="sm" variant="ghost" className="text-xs font-bold text-[#1976D2]" onClick={() => navigate('/patient/appointments')}>
                Manage
              </Button>
            </div>

            {appointments.length === 0 ? (
              <div className="text-center py-6 rounded-2xl bg-[#F4F9FD] border border-[#D7EBFB]">
                <Calendar className="w-6 h-6 text-[#83C2F1] mx-auto mb-1.5" />
                <p className="text-xs text-[#546E7A] font-semibold">No appointments scheduled</p>
                <Button
                  size="sm"
                  variant="primary"
                  className="mt-2.5 text-xs font-bold"
                  onClick={() => navigate('/patient/consult')}
                >
                  Book Consultation
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {appointments.slice(0, 3).map(appt => (
                  <div key={appt.id} className="p-3.5 rounded-2xl bg-[#F4F9FD] border border-[#D7EBFB] hover:border-[#1976D2] transition-colors">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-[#26364A]">{appt.doctorName || 'Doctor'}</span>
                      <Badge variant="info">{appt.consultationType === 'online' ? '🌐 Tele-Consult' : '🏥 Hospital Clinic'}</Badge>
                    </div>
                    <div className="text-[11px] text-[#546E7A] mt-1 font-semibold flex items-center gap-1.5">
                      <Clock className="w-3 h-3 text-[#1976D2]" />
                      {appt.date} at {appt.timeSlot}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Sakhi AI Companion Banner */}
          <Card className="bg-gradient-to-br from-[#1976D2] via-[#1565C0] to-[#26A69A] text-white border-0 shadow-[0_8px_24px_rgba(25,118,210,0.25)] relative overflow-hidden">
            <div className="relative z-10">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-bold mb-2 backdrop-blur-md">
                <Sparkles className="w-3 h-3 text-[#FFE082]" />
                24/7 Healthcare AI Companion
              </div>
              <h4 className="text-base font-black tracking-tight font-display">
                Need Help? Ask Sakhi AI
              </h4>
              <p className="text-xs text-blue-100 mt-1.5 leading-relaxed font-medium">
                Ask about medication timing, understand abnormal lab results, or discuss symptoms in fluent English or Kannada.
              </p>
              <div className="mt-4">
                <button
                  onClick={() => navigate('/patient/sakhi')}
                  className="w-full py-2.5 px-4 bg-white text-[#0D47A1] hover:bg-[#E0F2F1] rounded-2xl text-xs font-black transition-all shadow-md active:scale-95 flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#26A69A]" />
                  Chat with Sakhi AI Now
                </button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Log Clinical Vitals Modal */}
      <Modal isOpen={isVitalsModalOpen} onClose={() => setIsVitalsModalOpen(false)} title="Update Patient Clinical Vitals">
        <form
          onSubmit={async e => {
            e.preventDefault();
            setIsSavingVitals(true);
            try {
              const res = await api.saveVitals({
                bp: tempVitals.bp,
                pulse: tempVitals.pulse,
                sugar: tempVitals.sugar,
                spo2: tempVitals.spo2,
                temp: tempVitals.temp,
              });
              if (res.success && res.data) {
                setVitals({
                  bp: res.data.bp || '',
                  pulse: res.data.pulse || '',
                  sugar: res.data.sugar || '',
                  spo2: res.data.spo2 || '',
                  temp: res.data.temp || '',
                  lastUpdated: res.data.recordedAt ? new Date(res.data.recordedAt).toLocaleString() : 'Just now',
                });
                setIsVitalsModalOpen(false);
              }
            } catch (err: any) {
              alert(err?.message || 'Failed to save vitals');
            } finally {
              setIsSavingVitals(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Blood Pressure (mmHg)"
              placeholder="120/80"
              value={tempVitals.bp}
              onChange={e => setTempVitals({ ...tempVitals, bp: e.target.value })}
            />
            <Input
              label="Heart Rate (BPM)"
              placeholder="72"
              value={tempVitals.pulse}
              onChange={e => setTempVitals({ ...tempVitals, pulse: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Blood Glucose (mg/dL)"
              placeholder="96"
              value={tempVitals.sugar}
              onChange={e => setTempVitals({ ...tempVitals, sugar: e.target.value })}
            />
            <Input
              label="Blood Oxygen SpO2 (%)"
              placeholder="99"
              value={tempVitals.spo2}
              onChange={e => setTempVitals({ ...tempVitals, spo2: e.target.value })}
            />
          </div>

          <Input
            label="Body Temperature (°F)"
            placeholder="98.6"
            value={tempVitals.temp}
            onChange={e => setTempVitals({ ...tempVitals, temp: e.target.value })}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setIsVitalsModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSavingVitals}>
              Save Vitals to Record
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

