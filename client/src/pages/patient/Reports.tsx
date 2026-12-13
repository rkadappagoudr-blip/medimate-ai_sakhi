import React, { useState, useEffect } from 'react';
import { FileCheck2, Upload, Volume2, VolumeX, Sparkles, AlertCircle, RefreshCw, Eye, Trash2, Play, Pause, Square } from 'lucide-react';
import { api } from '../../services/api';
import { useAccessibility } from '../../contexts/AccessibilityContext';
import { useSakhi } from '../../contexts/SakhiContext';
import { SakhiFormattedText } from '../../components/sakhi/SakhiFormattedText';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';

function englishReportSummary(report: any): string {
  return report.aiSummaryEn || report.aiSummary || '';
}

export const ReportsPage: React.FC = () => {
  const [reports, setReports] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<any>(null);

  // Upload modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [reportName, setReportName] = useState('');
  const [category, setCategory] = useState('lab_report');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const { speak, pauseSpeaking, resumeSpeaking, stopSpeaking, isSpeaking, isPaused } = useAccessibility();
  const { openSakhi, language } = useSakhi();
  const [activeReadingReportId, setActiveReadingReportId] = useState<string | null>(null);
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);

  const loadReports = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await api.getReports();
      if (res.success && res.data) setReports(res.data);
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  // Poll automatically while any report is pending OCR or AI analysis
  useEffect(() => {
    const pendingIds = reports
      .filter(r => r.processingStatus === 'pending' || r.processingStatus === 'processing')
      .map(r => r.id);
    if (pendingIds.length === 0) return;

    const timer = setTimeout(async () => {
      try {
        const res = await api.getReports();
        if (res.success && Array.isArray(res.data)) {
          setReports(res.data);
          const finishedAny = res.data.some(
            (r: any) => pendingIds.includes(r.id) && r.processingStatus === 'completed'
          );
          if (finishedAny) {
            window.dispatchEvent(new Event('medimate:notifications-refresh'));
          }
        }
      } catch {
        // Non-fatal
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [reports]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Please select a report file');
      return;
    }
    setUploadError('');
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('reportName', reportName || selectedFile.name);
      formData.append('category', category);

      await api.uploadReport(formData);
      setIsUploadOpen(false);
      setSelectedFile(null);
      setReportName('');
      await loadReports();
      window.dispatchEvent(new Event('medimate:notifications-refresh'));
    } catch (err: any) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setIsUploading(false);
    }
  };

  const handleExplainWithSakhi = (report: any) => {
    openSakhi({
      context: {
        type: 'report',
        reportId: report.id,
        reportName: report.reportName,
        category: report.category,
        reportDate: report.reportDate,
        extractedText: report.extractedText,
        aiSummary: report.aiSummary,
        aiSummaryEn: report.aiSummaryEn || report.aiSummary,
        aiSummaryKn: report.aiSummaryKn,
        findings: report.findings,
      },
      initialPrompt:
        language === 'kn'
          ? `ದಯವಿಟ್ಟು "${report.reportName}" ವರದಿಯನ್ನು ಸರಳ ಕನ್ನಡದಲ್ಲಿ ವಿವರಿಸಿ. ವರದಿಯ ಮಿತಿಯ ಹೊರಗಿನ ಮೌಲ್ಯಗಳನ್ನು ತೋರಿಸಿ ಮತ್ತು ವೈದ್ಯಕೀಯ ಪದಗಳನ್ನು ವಿವರಿಸಿ.`
          : `Please explain my "${report.reportName}" report in simple English, highlight any values outside the reference range, and explain the medical terminology.`,
    });
  };

  const handleReanalyze = async (report: any) => {
    setReanalyzingId(report.id);
    try {
      const res = await api.summarizeReport(report.id, language);
      if (res.success && res.data) {
        setReports(prev =>
          prev.map(r =>
            r.id === report.id
              ? {
                  ...r,
                  aiSummary: res.data.aiSummary,
                  aiSummaryEn: res.data.aiSummaryEn,
                  aiSummaryKn: res.data.aiSummaryKn,
                  findings: res.data.findings,
                  extractedText: res.data.extractedText ?? r.extractedText,
                  processingStatus: 'completed',
                }
              : r
          )
        );
        if (selectedReport?.id === report.id) {
          setSelectedReport((prev: any) =>
            prev
              ? {
                  ...prev,
                  aiSummary: res.data.aiSummary,
                  aiSummaryEn: res.data.aiSummaryEn,
                  aiSummaryKn: res.data.aiSummaryKn,
                  findings: res.data.findings,
                  extractedText: res.data.extractedText ?? prev.extractedText,
                  processingStatus: 'completed',
                }
              : null
          );
        }
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to re-analyze report');
    } finally {
      setReanalyzingId(null);
    }
  };

  const handleDeleteReport = async (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to permanently delete "${name}"?`)) {
      try {
        await api.deleteReport(id);
        if (selectedReport?.id === id) {
          setSelectedReport(null);
        }
        loadReports();
      } catch (err: any) {
        alert(err.message || 'Failed to delete report');
      }
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-[#26364A]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <FileCheck2 className="w-3.5 h-3.5 text-[#26A69A]" /> Diagnostic Lab & Pathology Records
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Medical Reports & AI Summaries</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Upload diagnostic blood tests, scans & ECGs to receive instant, patient-friendly AI interpretations.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => setIsUploadOpen(true)}
          icon={<Upload className="w-4 h-4" />}
          className="bg-[#26A69A] hover:bg-[#00897B] text-white font-bold"
        >
          Upload Medical Report
        </Button>
      </div>

      {reports.length === 0 ? (
        <Card className="text-center py-12 border-[#D7EBFB]">
          <FileCheck2 className="w-12 h-12 text-[#83C2F1] mx-auto mb-3" />
          <h3 className="text-base font-black text-[#26364A]">No reports uploaded yet</h3>
          <p className="text-xs text-[#546E7A] mt-1 max-w-sm mx-auto font-medium">
            Upload your laboratory tests, lipid profiles, complete blood counts, or ultrasound reports for automated clinical AI review.
          </p>
          <Button
            variant="primary"
            size="sm"
            className="mt-4 font-bold"
            onClick={() => setIsUploadOpen(true)}
            icon={<Upload className="w-4 h-4" />}
          >
            Upload First Report
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {reports.map(rep => (
            <Card key={rep.id} className="flex flex-col justify-between hover:border-[#1976D2] border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.06)] hover:-translate-y-1 transition-all">
              <div className="space-y-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-3 rounded-2xl bg-[#EDF6FD] text-[#1976D2] border border-[#D7EBFB]">
                      <FileCheck2 className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-base font-black text-[#26364A]">{rep.reportName}</h3>
                      <div className="text-xs text-[#546E7A] mt-0.5 font-medium">
                        Uploaded on {new Date(rep.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>

                  <Badge variant={rep.processingStatus === 'completed' ? 'success' : 'warning'}>
                    {rep.processingStatus === 'completed' ? '✓ Analyzed' : rep.processingStatus}
                  </Badge>
                </div>

                {/* AI Summary Card Box */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-white to-[#F4F9FD] border border-[#D7EBFB] space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#1976D2]">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#26A69A]" /> Sakhi AI Clinical Summary
                    </span>
                    {(englishReportSummary(rep) || rep.aiSummaryKn) && (
                      <div className="flex items-center gap-1">
                        {activeReadingReportId === rep.id && (isSpeaking || isPaused) ? (
                          <>
                            {isPaused ? (
                              <button
                                onClick={() => resumeSpeaking()}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-600 text-white text-[11px] font-bold shadow-xs hover:bg-teal-500"
                                title="Resume hearing"
                              >
                                <Play className="w-3 h-3" /> Resume
                              </button>
                            ) : (
                              <button
                                onClick={() => pauseSpeaking()}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-400 text-midnight-950 text-[11px] font-bold shadow-xs hover:bg-amber-300"
                                title="Pause hearing"
                              >
                                <Pause className="w-3 h-3" /> Pause
                              </button>
                            )}
                            <button
                              onClick={() => {
                                stopSpeaking();
                                setActiveReadingReportId(null);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-semibold hover:bg-rose-100"
                              title="Stop hearing"
                            >
                              <Square className="w-2.5 h-2.5 fill-current" /> Stop
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => {
                              setActiveReadingReportId(rep.id);
                              speak(
                                language === 'kn'
                                  ? rep.aiSummaryKn || englishReportSummary(rep)
                                  : englishReportSummary(rep) || rep.aiSummaryKn,
                                language === 'kn' && rep.aiSummaryKn ? 'kn' : 'en'
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-50 text-teal-800 text-[11px] font-semibold hover:bg-teal-100 transition-colors"
                            title="Read summary aloud"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-teal-600" /> Read Aloud
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {englishReportSummary(rep) || rep.aiSummaryKn ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <section className="rounded-xl border border-[#D7EBFB] bg-white p-3 space-y-1.5">
                        <h4 className="text-[11px] uppercase tracking-wide font-bold text-[#1976D2]">English summary</h4>
                        <div className="text-xs text-midnight-800 leading-relaxed whitespace-pre-line">
                          <SakhiFormattedText text={englishReportSummary(rep) || 'English summary is not available yet.'} />
                        </div>
                      </section>
                      <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-1.5">
                        <h4 className="text-[11px] uppercase tracking-wide font-bold text-teal-800">ಕನ್ನಡ ಸಾರಾಂಶ</h4>
                        <div className="text-xs text-midnight-800 leading-relaxed whitespace-pre-line">
                          {rep.aiSummaryKn ? (
                            <SakhiFormattedText text={rep.aiSummaryKn} />
                          ) : (
                            <span className="text-midnight-500">
                              Kannada summary is not available for this older report. Use Re-analyze to generate both languages.
                            </span>
                          )}
                        </div>
                      </section>
                    </div>
                  ) : (
                    <p className="text-xs text-midnight-600 leading-relaxed">
                      Extracting clinical text and generating English and Kannada summaries...
                    </p>
                  )}

                  {rep.findings && (
                    <div className="pt-2 border-t border-midnight-100 text-xs">
                      <span className="font-semibold text-midnight-900 block mb-1">Extracted Values & Key Findings:</span>
                      <span className="text-midnight-700 whitespace-pre-line">
                        <SakhiFormattedText text={rep.findings} />
                      </span>
                    </div>
                  )}

                  {rep.processingStatus === 'completed' && (!rep.extractedText || rep.extractedText.trim().length < 25) && (
                    <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                      Low text readability detected in this file. For best accuracy, upload a clearer scan or digital PDF.
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-200 text-[11px] text-amber-900 leading-tight">
                  <span className="font-bold">Medical Notice: </span>
                  AI summaries are for patient education only and do not replace professional physician assessment.
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-midnight-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleExplainWithSakhi(rep)}
                    icon={<Sparkles className="w-3.5 h-3.5 text-teal-600" />}
                  >
                    Ask Sakhi
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    isLoading={reanalyzingId === rep.id}
                    onClick={() => handleReanalyze(rep)}
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    title="Re-run OCR and AI summary"
                  >
                    Re-analyze
                  </Button>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedReport(rep)}
                    icon={<Eye className="w-3.5 h-3.5" />}
                  >
                    View
                  </Button>
                  <button
                    onClick={() => handleDeleteReport(rep.id, rep.reportName)}
                    className="p-2 text-midnight-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                    title="Delete Report"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Upload Report Modal */}
      <Modal isOpen={isUploadOpen} onClose={() => setIsUploadOpen(false)} title="Upload Medical Report">
        <form onSubmit={handleUpload} className="space-y-4">
          {uploadError && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-midnight-900 mb-1">Select Report File</label>
            <input
              type="file"
              required
              accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp,.gif,.bmp,.tiff"
              onChange={e => setSelectedFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-midnight-700 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 cursor-pointer"
            />
            <p className="text-[11px] text-midnight-400 mt-1">Supported: PDF, Images (JPG, PNG, WEBP), DOC, DOCX, TXT</p>
          </div>

          <Input
            label="Report Title"
            placeholder="e.g. Complete Blood Count (CBC) & Lipid Panel"
            value={reportName}
            onChange={e => setReportName(e.target.value)}
          />

          <div>
            <label className="block text-sm font-semibold text-midnight-900 mb-1">Report Category</label>
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full rounded-xl border border-midnight-200 bg-white text-midnight-950 text-sm py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="lab_report">Blood / Pathology Lab Report</option>
              <option value="ecg_report">ECG / Electrocardiogram</option>
              <option value="xray">X-Ray / MRI / Ultrasound</option>
              <option value="discharge_summary">Hospital Discharge Summary</option>
              <option value="other">Other Diagnostic Document</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setIsUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isUploading}>
              Upload & Generate Summary
            </Button>
          </div>
        </form>
      </Modal>

      {/* View Full Report Details Modal */}
      {selectedReport && (
        <Modal isOpen={!!selectedReport} onClose={() => setSelectedReport(null)} title={selectedReport.reportName}>
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-midnight-50">
              <span className="font-bold text-midnight-900">Category: </span>
              <span className="capitalize">{selectedReport.category.replace('_', ' ')}</span>
            </div>

            <div>
              <h5 className="font-bold text-midnight-950 mb-1">AI Plain-Language Summary:</h5>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <section className="p-3 rounded-xl bg-[#F4F9FD] border border-[#D7EBFB] text-midnight-800 leading-relaxed whitespace-pre-wrap">
                  <h5 className="font-bold text-[#0D47A1] mb-1">English summary</h5>
                  <SakhiFormattedText text={englishReportSummary(selectedReport) || 'Summary in progress'} />
                </section>
                <section className="p-3 rounded-xl bg-teal-50/50 border border-teal-200 text-midnight-800 leading-relaxed whitespace-pre-wrap">
                  <h5 className="font-bold text-teal-900 mb-1">ಕನ್ನಡ ಸಾರಾಂಶ</h5>
                  {selectedReport.aiSummaryKn ? (
                    <SakhiFormattedText text={selectedReport.aiSummaryKn} />
                  ) : (
                    <span className="text-midnight-500">
                      Kannada summary is not available for this older report. Use Re-analyze to generate both languages.
                    </span>
                  )}
                </section>
              </div>
            </div>

            {selectedReport.extractedText && (
              <div>
                <h5 className="font-bold text-midnight-950 mb-1">Extracted Document Text:</h5>
                <div className="p-3 rounded-xl bg-midnight-50 border border-midnight-200 font-mono text-[11px] text-midnight-700 max-h-48 overflow-y-auto whitespace-pre-wrap">
                  {selectedReport.extractedText}
                </div>
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              <strong>Disclaimer:</strong> Extracted values come from your uploaded report; AI interpretations help explain terminology and are not a substitute for a doctor's clinical evaluation.
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const rep = selectedReport;
                    setSelectedReport(null);
                    handleExplainWithSakhi(rep);
                  }}
                  icon={<Sparkles className="w-3.5 h-3.5" />}
                >
                  Ask Sakhi
                </Button>
                {isSpeaking || isPaused ? (
                  <>
                    {isPaused ? (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => resumeSpeaking()}
                        icon={<Play className="w-4 h-4" />}
                      >
                        Resume Hearing
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="bg-amber-50 text-amber-900 border-amber-300"
                        onClick={() => pauseSpeaking()}
                        icon={<Pause className="w-4 h-4" />}
                      >
                        Pause Hearing
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => stopSpeaking()}
                      icon={<Square className="w-3.5 h-3.5 text-rose-500 fill-current" />}
                    >
                      Stop
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      speak(
                        language === 'kn'
                          ? selectedReport.aiSummaryKn || englishReportSummary(selectedReport) || selectedReport.reportName
                          : englishReportSummary(selectedReport) || selectedReport.aiSummaryKn || selectedReport.reportName,
                        language === 'kn' && selectedReport.aiSummaryKn ? 'kn' : 'en'
                      )
                    }
                    icon={<Volume2 className="w-4 h-4" />}
                  >
                    Listen (Read Aloud)
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => handleDeleteReport(selectedReport.id, selectedReport.reportName)}
                  icon={<Trash2 className="w-4 h-4" />}
                >
                  Delete Report
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setSelectedReport(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

