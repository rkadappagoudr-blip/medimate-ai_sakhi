import React, { useState, useEffect } from 'react';
import { FileText, Upload, Trash2, Download, Search, Filter, AlertCircle, FileCheck2, Eye, ExternalLink, Sparkles } from 'lucide-react';
import { api } from '../../services/api';
import { useSakhi } from '../../contexts/SakhiContext';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';

export const DocumentsPage: React.FC = () => {
  const [documents, setDocuments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [viewingDoc, setViewingDoc] = useState<any | null>(null);

  // Upload modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customName, setCustomName] = useState('');
  const [docCategory, setDocCategory] = useState('health_insurance');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const { openSakhi } = useSakhi();

  const loadDocuments = async () => {
    setIsLoading(true);
    try {
      const res = await api.getDocuments(category === 'all' ? undefined : category, search || undefined);
      if (res.success && res.data) setDocuments(res.data);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, [category]);

  // Poll automatically while any uploaded document is pending OCR/text extraction
  useEffect(() => {
    const pendingIds = documents
      .filter(d => d.processingStatus === 'pending' || d.processingStatus === 'processing')
      .map(d => d.id);
    if (pendingIds.length === 0) return;

    const timer = setTimeout(async () => {
      try {
        const res = await api.getDocuments(category === 'all' ? undefined : category, search || undefined);
        if (res.success && Array.isArray(res.data)) {
          setDocuments(res.data);
          if (viewingDoc) {
            const refreshed = res.data.find((d: any) => d.id === viewingDoc.id);
            if (refreshed) setViewingDoc(refreshed);
          }
        }
      } catch {
        // Non-fatal
      }
    }, 2200);
    return () => clearTimeout(timer);
  }, [documents, category, search, viewingDoc]);

  const handleAnalyzeWithSakhi = (doc: any) => {
    openSakhi({
      context: {
        type: 'report',
        reportId: '',
        documentId: doc.id,
        reportName: doc.originalName,
        category: doc.category,
        reportDate: doc.createdAt,
        extractedText: doc.extractedText || '',
      },
      initialPrompt: `Please read and analyze my uploaded document "${doc.originalName}" and explain any health checkup details or medical terms in simple language.`,
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadDocuments();
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Please select a document file to upload');
      return;
    }
    setUploadError('');
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('category', docCategory);
      if (customName) formData.append('customName', customName);

      await api.uploadDocument(formData);
      setIsUploadOpen(false);
      setSelectedFile(null);
      setCustomName('');
      loadDocuments();
    } catch (err: any) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (id: string, name?: string) => {
    if (window.confirm(`Are you sure you want to permanently delete "${name || 'this document'}"?`)) {
      try {
        await api.deleteDocument(id);
        loadDocuments();
      } catch (err: any) {
        alert(err.message || 'Failed to delete document');
      }
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-[#26364A]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <FileText className="w-3.5 h-3.5 text-[#26A69A]" /> Encrypted Medical Document Vault
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Document Management</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Securely upload, organize, and preview identity records, insurance policies, and clinical documents.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => setIsUploadOpen(true)}
          icon={<Upload className="w-4 h-4" />}
          className="bg-[#26A69A] hover:bg-[#00897B] text-white font-bold"
        >
          Upload Document
        </Button>
      </div>

      {/* Filter and Search Bar */}
      <Card className="p-4 border-[#D7EBFB] shadow-2xs">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3.5 top-3 w-4 h-4 text-[#546E7A]" />
            <input
              type="text"
              placeholder="Search documents by name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-2xl border border-[#D7EBFB] focus:outline-none focus:ring-2 focus:ring-[#1976D2] font-medium"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#546E7A] shrink-0" />
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="rounded-2xl border border-[#D7EBFB] py-2.5 px-3 text-sm text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#1976D2] bg-white"
            >
              <option value="all">All Categories</option>
              <option value="aadhaar">Aadhaar Card</option>
              <option value="ration_card">Ration Card</option>
              <option value="health_insurance">Health Insurance</option>
              <option value="prescription">Prescription</option>
              <option value="lab_report">Lab Report</option>
              <option value="ecg_report">ECG Report</option>
              <option value="xray">X-Ray / Scan</option>
              <option value="other">Other Document</option>
            </select>

            <Button type="submit" variant="secondary" size="sm">
              Search
            </Button>
          </div>
        </form>
      </Card>

      {/* Document List */}
      {documents.length === 0 ? (
        <Card className="text-center py-12">
          <FileText className="w-12 h-12 text-midnight-200 mx-auto mb-3" />
          <h3 className="text-base font-bold text-midnight-950">No documents found</h3>
          <p className="text-xs text-midnight-500 mt-1 max-w-sm mx-auto">
            Upload your health insurance policy, prescription copies, or diagnostic cards for safe record-keeping.
          </p>
          <Button
            variant="primary"
            size="sm"
            className="mt-4"
            onClick={() => setIsUploadOpen(true)}
            icon={<Upload className="w-4 h-4" />}
          >
            Upload Document Now
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {documents.map(doc => (
            <Card key={doc.id} className="flex flex-col justify-between hover:border-teal-300">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="p-2.5 rounded-xl bg-ocean-50 text-ocean-700">
                    <FileText className="w-5 h-5" />
                  </div>
                  <Badge variant={doc.category === 'health_insurance' ? 'info' : 'neutral'}>
                    {doc.category.replace('_', ' ')}
                  </Badge>
                </div>

                <h4 className="mt-3 text-sm font-bold text-midnight-950 line-clamp-1">
                  {doc.originalName}
                </h4>

                <div className="mt-2 text-[11px] text-midnight-500 space-y-0.5">
                  <div>Size: {(doc.fileSize / 1024).toFixed(1)} KB</div>
                  <div>Uploaded: {new Date(doc.createdAt).toLocaleDateString()}</div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#EDF6FD] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleAnalyzeWithSakhi(doc)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 px-2.5 py-1.5 rounded-xl border border-teal-200 transition-colors"
                    title="Analyze with Sakhi AI"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Ask Sakhi
                  </button>

                  <button
                    onClick={() => setViewingDoc(doc)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1976D2] hover:text-[#0D47A1] bg-[#EDF6FD] hover:bg-[#D7EBFB] px-3 py-1.5 rounded-xl border border-[#D7EBFB] transition-colors shadow-2xs"
                    title="View Document Preview"
                  >
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>

                  <a
                    href={api.getDocumentUrl(doc.id, 'download')}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#546E7A] hover:text-[#26364A] px-2.5 py-1.5 rounded-xl hover:bg-[#F4F9FD] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </a>
                </div>

                <button
                  onClick={() => handleDelete(doc.id, doc.originalName)}
                  className="px-2.5 py-1.5 text-[#546E7A] hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors flex items-center gap-1 text-xs font-semibold"
                  title="Delete Document"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      <Modal isOpen={isUploadOpen} onClose={() => setIsUploadOpen(false)} title="Upload Medical or Identity Document">
        <form onSubmit={handleUpload} className="space-y-4">
          {uploadError && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-midnight-900 mb-1">Select File</label>
            <input
              type="file"
              required
              accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp,.gif,.bmp,.tiff"
              onChange={e => setSelectedFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-midnight-700 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 cursor-pointer"
            />
            <p className="text-[11px] text-midnight-400 mt-1">Supported: PDF, Images (JPG, PNG, WEBP), DOC, DOCX, TXT</p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-midnight-900 mb-1">Document Category</label>
            <select
              value={docCategory}
              onChange={e => setDocCategory(e.target.value)}
              className="w-full rounded-xl border border-midnight-200 bg-white text-midnight-950 text-sm py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="health_insurance">Health Insurance Document</option>
              <option value="prescription">Doctor Prescription</option>
              <option value="lab_report">Laboratory / Blood Test</option>
              <option value="ecg_report">ECG / Cardiology Report</option>
              <option value="xray">X-Ray / MRI / CT Scan</option>
              <option value="aadhaar">Aadhaar Card (Encrypted Storage)</option>
              <option value="ration_card">Ration Card</option>
              <option value="other">Other Medical Document</option>
            </select>
          </div>

          <Input
            label="Document Name / Label (Optional)"
            placeholder="e.g. Star Health Insurance Policy 2026"
            value={customName}
            onChange={e => setCustomName(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setIsUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isUploading}>
              Upload & Save Securely
            </Button>
          </div>
        </form>
      </Modal>

      {/* Document Viewer Modal */}
      <Modal
        isOpen={Boolean(viewingDoc)}
        onClose={() => setViewingDoc(null)}
        title={viewingDoc?.originalName || 'Document Viewer'}
      >
        {viewingDoc && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[#546E7A] pb-2 border-b border-[#EDF6FD]">
              <span>Category: <strong className="text-[#26364A] capitalize">{viewingDoc.category.replace('_', ' ')}</strong></span>
              <span>Size: <strong>{(viewingDoc.fileSize / 1024).toFixed(1)} KB</strong></span>
            </div>

            {/* Document Inline Content Viewer */}
            <div className="rounded-2xl border border-[#D7EBFB] bg-[#F4F9FD] p-2 overflow-hidden flex items-center justify-center min-h-[280px] max-h-[500px]">
              {viewingDoc.mimeType?.startsWith('image/') ? (
                <img
                  src={api.getDocumentUrl(viewingDoc.id, 'view')}
                  alt={viewingDoc.originalName}
                  className="max-h-[460px] w-auto max-w-full rounded-xl object-contain shadow-xs"
                />
              ) : viewingDoc.mimeType === 'application/pdf' ? (
                <iframe
                  src={api.getDocumentUrl(viewingDoc.id, 'view')}
                  title={viewingDoc.originalName}
                  className="w-full h-[450px] rounded-xl border-0"
                />
              ) : (
                <div className="text-center p-8 space-y-3">
                  <FileText className="w-14 h-14 text-[#1976D2] mx-auto opacity-70" />
                  <div className="text-sm font-bold text-[#26364A]">{viewingDoc.originalName}</div>
                  <p className="text-xs text-[#546E7A]">
                    Preview mode for {viewingDoc.mimeType || 'medical document'}. You can open it in a new window or download it.
                  </p>
                  <a
                    href={api.getDocumentUrl(viewingDoc.id, 'view')}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1976D2] text-white text-xs font-bold shadow-xs hover:bg-[#1565C0]"
                  >
                    <ExternalLink className="w-4 h-4" /> Open Fullscreen
                  </a>
                </div>
              )}
            </div>

            {viewingDoc.extractedText && (
              <div className="p-3.5 rounded-2xl bg-[#EDF6FD] border border-[#D7EBFB] space-y-1">
                <div className="text-xs font-bold text-[#0D47A1] flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5" /> Extracted Clinical / OCR Summary:
                </div>
                <p className="text-xs text-[#26364A] whitespace-pre-wrap max-h-28 overflow-y-auto">
                  {viewingDoc.extractedText}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-[#EDF6FD] gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const doc = viewingDoc;
                    setViewingDoc(null);
                    handleAnalyzeWithSakhi(doc);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition-all"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Analyze with Sakhi
                </button>
                <a
                  href={api.getDocumentUrl(viewingDoc.id, 'view')}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[#1976D2] hover:bg-[#EDF6FD] border border-transparent hover:border-[#D7EBFB] transition-all"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open in New Tab
                </a>
              </div>

              <a
                href={api.getDocumentUrl(viewingDoc.id, 'download')}
                download
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#26A69A] hover:bg-[#00897B] text-white text-xs font-bold shadow-xs transition-all"
              >
                <Download className="w-3.5 h-3.5" /> Download File
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

