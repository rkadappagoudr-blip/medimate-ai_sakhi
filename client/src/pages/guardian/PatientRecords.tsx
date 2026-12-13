import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, FileCheck2, Pill, Calendar, Heart, Shield, AlertCircle } from 'lucide-react';
import { api } from '../../services/api';
import { SakhiFormattedText } from '../../components/sakhi/SakhiFormattedText';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';

export const GuardianPatientRecordsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialPatientId = searchParams.get('patientId') || '';

  const [patients, setPatients] = useState<any[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState(initialPatientId);
  const [records, setRecords] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'profile' | 'reports' | 'medications' | 'appointments'>('profile');

  useEffect(() => {
    api.getMyPatients().then(res => {
      if (res.success && res.data) {
        setPatients(res.data);
        if (!selectedPatientId && res.data.length > 0) {
          setSelectedPatientId(res.data[0].patientUserId);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (selectedPatientId) {
      setIsLoading(true);
      api.getPatientRecords(selectedPatientId)
        .then(res => {
          if (res.success && res.data) setRecords(res.data);
        })
        .finally(() => setIsLoading(false));
    }
  }, [selectedPatientId]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-midnight-950">Patient Care Records</h1>
          <p className="text-xs text-midnight-500">
            View authorized medical information, prescriptions, and reports for connected patients.
          </p>
        </div>

        {/* Patient Switcher */}
        {patients.length > 0 && (
          <select
            value={selectedPatientId}
            onChange={e => setSelectedPatientId(e.target.value)}
            className="rounded-xl border border-midnight-200 py-2.5 px-3 text-xs font-bold text-midnight-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 shadow-sm"
          >
            {patients.map(p => (
              <option key={p.patientUserId} value={p.patientUserId}>
                {p.patientName} ({p.relationshipType})
              </option>
            ))}
          </select>
        )}
      </div>

      {patients.length === 0 ? (
        <Card className="text-center py-12">
          <Users className="w-12 h-12 text-midnight-200 mx-auto mb-3" />
          <h3 className="text-base font-bold text-midnight-950">No Connected Patients</h3>
          <p className="text-xs text-midnight-500 mt-1">
            You do not have any patient relationships authorized yet.
          </p>
        </Card>
      ) : !records ? (
        <Card className="text-center py-12">
          <p className="text-xs text-midnight-500">Loading patient care records...</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Patient Overview Card */}
          <Card className="bg-gradient-to-r from-ocean-50 to-teal-50 border-teal-200">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center font-bold text-base shadow-sm">
                  {records.patientInfo.name?.charAt(0) || 'P'}
                </div>
                <div>
                  <h3 className="text-base font-bold text-midnight-950">{records.patientInfo.name}</h3>
                  <div className="text-xs text-midnight-600 mt-0.5">
                    {records.patientInfo.phone} • {records.patientInfo.email}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                {records.patientInfo.bloodGroup && (
                  <Badge variant="info">Blood: {records.patientInfo.bloodGroup}</Badge>
                )}
                <Badge variant="neutral">Guardian Authorized</Badge>
              </div>
            </div>
          </Card>

          {/* Navigation Tabs */}
          <div className="flex gap-2 border-b border-midnight-100">
            {[
              { id: 'profile', label: 'Medical Profile' },
              { id: 'reports', label: `Reports (${records.reports?.length || 0})` },
              { id: 'medications', label: `Medications (${records.medications?.length || 0})` },
              { id: 'appointments', label: `Appointments (${records.appointments?.length || 0})` },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`py-3 px-4 text-xs font-bold border-b-2 transition-all ${
                  activeTab === tab.id
                    ? 'border-teal-600 text-teal-700'
                    : 'border-transparent text-midnight-400 hover:text-midnight-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Profile */}
          {activeTab === 'profile' && (
            <Card className="space-y-4">
              <div>
                <h4 className="text-xs font-bold text-midnight-400 uppercase tracking-wider mb-2">
                  Allergies & Sensitivities
                </h4>
                {records.patientInfo.allergies?.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {records.patientInfo.allergies.map((a: string, i: number) => (
                      <span key={i} className="px-3 py-1 rounded-xl bg-red-50 text-red-700 text-xs font-semibold border border-red-200">
                        {a}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-midnight-500">No known allergies logged.</p>
                )}
              </div>

              <div className="pt-4 border-t border-midnight-100">
                <h4 className="text-xs font-bold text-midnight-400 uppercase tracking-wider mb-2">
                  Chronic Conditions
                </h4>
                {records.patientInfo.chronicConditions?.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {records.patientInfo.chronicConditions.map((c: string, i: number) => (
                      <span key={i} className="px-3 py-1 rounded-xl bg-ocean-50 text-ocean-700 text-xs font-semibold border border-ocean-200">
                        {c}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-midnight-500">No chronic conditions recorded.</p>
                )}
              </div>
            </Card>
          )}

          {/* Tab 2: Reports */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              {records.reports?.length === 0 ? (
                <Card className="text-center py-8 text-xs text-midnight-500">
                  No medical reports available for this patient.
                </Card>
              ) : (
                records.reports.map((r: any) => (
                  <Card key={r.id} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-midnight-950">{r.reportName}</h4>
                      <Badge variant="neutral">{r.category}</Badge>
                    </div>
                    {(r.aiSummaryEn || r.aiSummary || r.aiSummaryKn) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-midnight-800 leading-relaxed">
                        <div className="p-3.5 rounded-2xl bg-[#F4F9FD] border border-[#D7EBFB]">
                          <span className="font-bold text-[#0D47A1] block mb-1">English summary</span>
                          <SakhiFormattedText text={r.aiSummaryEn || r.aiSummary || ''} />
                        </div>
                        {r.aiSummaryKn && (
                          <div className="p-3.5 rounded-2xl bg-teal-50/50 border border-teal-200">
                            <span className="font-bold text-teal-950 block mb-1">ಕನ್ನಡ ಸಾರಾಂಶ</span>
                            <SakhiFormattedText text={r.aiSummaryKn} />
                          </div>
                        )}
                      </div>
                    )}
                    <div className="text-[11px] text-midnight-400">Date: {r.reportDate}</div>
                  </Card>
                ))
              )}
            </div>
          )}

          {/* Tab 3: Medications */}
          {activeTab === 'medications' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {records.medications?.length === 0 ? (
                <Card className="col-span-2 text-center py-8 text-xs text-midnight-500">
                  No active medications found.
                </Card>
              ) : (
                records.medications.map((m: any) => (
                  <Card key={m.id}>
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-midnight-950">{m.name}</h4>
                      <Badge variant="success">Active</Badge>
                    </div>
                    <div className="mt-2 text-xs space-y-1 text-midnight-600">
                      <div><span className="font-semibold text-midnight-900">Dosage:</span> {m.dosage}</div>
                      <div><span className="font-semibold text-midnight-900">Frequency:</span> {m.frequency.replace('_', ' ')}</div>
                      {m.instructions && <div><span className="font-semibold text-midnight-900">Instructions:</span> {m.instructions}</div>}
                    </div>
                  </Card>
                ))
              )}
            </div>
          )}

          {/* Tab 4: Appointments */}
          {activeTab === 'appointments' && (
            <div className="space-y-3">
              {records.appointments?.length === 0 ? (
                <Card className="text-center py-8 text-xs text-midnight-500">
                  No appointments logged.
                </Card>
              ) : (
                records.appointments.map((a: any) => (
                  <Card key={a.id} className="flex items-center justify-between p-4">
                    <div>
                      <div className="text-sm font-bold text-midnight-950">
                        {a.date} at {a.timeSlot}
                      </div>
                      <div className="text-xs text-midnight-500 capitalize">
                        {a.consultationType.replace('_', ' ')}
                      </div>
                    </div>
                    <Badge variant={a.status === 'confirmed' ? 'success' : 'neutral'}>
                      {a.status}
                    </Badge>
                  </Card>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

