import React, { useState, useEffect } from 'react';
import { Users, FileCheck2, Pill, Heart, Shield, Search } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';

export const DoctorPatientRecordsPage: React.FC = () => {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [respMessage, setRespMessage] = useState('');

  const loadAppointments = () => {
    setIsLoading(true);
    api.getAppointments()
      .then(res => {
        if (res.success && res.data) {
          setAppointments(res.data);
          if (selectedPatient) {
            const updated = res.data.find((a: any) => a.id === selectedPatient.id);
            if (updated) setSelectedPatient(updated);
          } else if (res.data.length > 0) {
            setSelectedPatient(res.data[0]);
          }
        }
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadAppointments();
  }, []);

  const handleRespond = async (id: string, action: 'accept' | 'reject') => {
    try {
      const res = await api.respondToAppointment(id, action);
      setRespMessage(res.message || 'Status updated and notifications sent.');
      loadAppointments();
      setTimeout(() => setRespMessage(''), 4000);
    } catch (err: any) {
      alert(err.message || 'Failed to update appointment');
    }
  };

  // Distinct patients list from appointments
  const uniquePatients = Array.from(
    new Map(appointments.map(a => [a.patientId, a])).values()
  );

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-midnight-950">Patient Clinical Records</h1>
        <p className="text-xs text-midnight-500">
          Review patient medical profiles, reported allergies, and diagnostic history for scheduled consultations.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Patient selector column */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-midnight-900">Consultation Patients</h3>
          {uniquePatients.length === 0 ? (
            <Card className="text-center py-8 text-xs text-midnight-500">
              No patients associated yet.
            </Card>
          ) : (
            uniquePatients.map((p: any) => (
              <div
                key={p.patientId}
                onClick={() => setSelectedPatient(p)}
                className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                  selectedPatient?.patientId === p.patientId
                    ? 'border-teal-500 bg-teal-50/50 shadow-sm'
                    : 'border-midnight-100 bg-white hover:border-midnight-200'
                }`}
              >
                <div className="font-bold text-sm text-midnight-950">{p.patientName || 'Patient'}</div>
                <div className="text-xs text-midnight-500 mt-0.5">{p.patientPhone || 'No phone recorded'}</div>
                <div className="text-[11px] text-teal-700 font-semibold mt-2">
                  Last visit: {p.date} ({p.consultationType})
                </div>
              </div>
            ))
          )}
        </div>

        {/* Selected patient details */}
        <div className="md:col-span-2 space-y-4">
          {selectedPatient ? (
            <>
              <Card className="bg-gradient-to-r from-ocean-50 to-teal-50 border-teal-200">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center font-bold text-base">
                    {selectedPatient.patientName?.charAt(0) || 'P'}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-midnight-950">{selectedPatient.patientName}</h3>
                    <div className="text-xs text-midnight-600">
                      Patient ID: {selectedPatient.patientId.slice(0, 8)} • Contact: {selectedPatient.patientPhone}
                    </div>
                  </div>
                </div>
              </Card>

              <Card className="space-y-4">
                <h4 className="text-sm font-bold text-midnight-950 pb-2 border-b border-midnight-100 flex items-center gap-2">
                  <Heart className="w-4 h-4 text-red-500" /> Clinical Assessment Context
                </h4>

                {selectedPatient.symptoms && (
                  <div>
                    <span className="text-xs font-bold text-midnight-900 block mb-1">Chief Reported Complaint / Symptoms:</span>
                    <div className="p-3 rounded-xl bg-midnight-50 border border-midnight-200 text-xs text-midnight-800">
                      {selectedPatient.symptoms}
                    </div>
                  </div>
                )}

                {selectedPatient.followUpInstructions && (
                  <div>
                    <span className="text-xs font-bold text-midnight-900 block mb-1">Previous Clinical Instructions:</span>
                    <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900">
                      {selectedPatient.followUpInstructions}
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-midnight-100">
                  <div className="text-xs text-midnight-500">
                    Appointment: <span className="font-bold text-midnight-950">{selectedPatient.date}</span> at <span className="font-bold text-midnight-950">{selectedPatient.timeSlot}</span> ({selectedPatient.status})
                  </div>

                  {selectedPatient.status === 'pending' && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handleRespond(selectedPatient.id, 'accept')}
                      >
                        Accept Appointment
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 border border-rose-200 hover:bg-rose-50"
                        onClick={() => handleRespond(selectedPatient.id, 'reject')}
                      >
                        Decline
                      </Button>
                    </div>
                  )}
                </div>

                {respMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl">
                    {respMessage}
                  </div>
                )}
              </Card>
            </>
          ) : (
            <Card className="text-center py-12 text-xs text-midnight-500">
              Select a patient on the left to review records.
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

