// src/services/pdfService.js
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

// Helper: safe user display
const getUserDisplay = (user) => {
  if (!user) return 'Unknown';
  const md = user.user_metadata || {};
  return md.name || md.full_name || md.username || user.email?.split('@')[0] || 'Unknown';
};

// Helper: format chemicals list for table
const chemicalsSummaryString = (chemicals = []) =>
  chemicals.map((chem) => {
    const name = chem.name || chem.chemical_name || 'Unknown';
    const qty = `${chem.quantity} ${chem.unit || ''}`.trim();
    const rem = chem.opened && chem.remaining_amount != null
      ? `; remaining ${chem.remaining_amount} ${chem.remaining_unit || ''}`.trim()
      : '';
    return `${name} (${qty}${rem})`;
  }).join('; ');

// Compute per-chemical totals (group by name + unit)
const computeChemicalTotals = (logs = []) => {
  const totals = new Map();
  logs.forEach((log) => {
    (log.chemicals || []).forEach((chem) => {
      const key = `${chem.name || chem.chemical_name}|${chem.unit || ''}`;
      const prev = totals.get(key) || { name: chem.name || chem.chemical_name, unit: chem.unit || '', qty: 0, opened: 0 };
      prev.qty += Number(chem.quantity || 0);
      if (chem.opened) prev.opened += 1;
      totals.set(key, prev);
    });
  });
  return Array.from(totals.values());
};

export const generateUsageReportPDF = (logs = [], { title = 'Usage Logs Summary', generatedByUser = null, dateRange = null } = {}) => {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Chemsphere', 40, 40);
  doc.setFontSize(14);
  doc.text(title, 40, 65);

  const meta = [
    `Generated: ${new Date().toLocaleString()}`,
    `By: ${getUserDisplay(generatedByUser)}`,
    dateRange ? `Range: ${dateRange}` : null
  ].filter(Boolean).join('  •  ');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(meta, 40, 82);

  // Summary stats
  const totalLogs = logs.length;
  const allChemicals = logs.flatMap(l => l.chemicals || []);
  const uniqueChemicals = new Set(allChemicals.map(c => `${c.name || c.chemical_name}`)).size;
  const totalQty = allChemicals.reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
  const totalOpened = allChemicals.filter(c => c.opened).length;

  doc.setFontSize(12);
  doc.text(`Summary: ${totalLogs} logs  •  ${uniqueChemicals} unique chemicals  •  ${totalQty} total quantity entries  •  ${totalOpened} opened`, 40, 105);

  // Table: Per-log details
  autoTable(doc, {
    startY: 125,
    head: [[ 'Date', 'User', 'Chemicals', 'Equipment', 'Notes' ]],
    body: logs.map(l => [
      new Date(l.date).toLocaleString(),
      l.userName || l.user_name || '—',
      chemicalsSummaryString(l.chemicals),
      (l.equipment || []).map(e => e.name).join('; '),
      l.notes || ''
    ]),
    styles: { fontSize: 9, cellPadding: 6, valign: 'top' },
    headStyles: { fillColor: [33, 150, 243] },
    columnStyles: { 4: { cellWidth: 140 } },
    didDrawPage: () => {
      // Footer with page numbers
      const pageCount = doc.internal.getNumberOfPages();
      const page = doc.internal.getCurrentPageInfo().pageNumber;
      doc.setFontSize(9);
      doc.text(`Page ${page} of ${pageCount}`, pageWidth - 80, doc.internal.pageSize.getHeight() - 20);
    }
  });

  // Table: Totals by chemical
  const totals = computeChemicalTotals(logs);
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 20,
    head: [[ 'Chemical', 'Unit', 'Total Qty', 'Opened Count' ]],
    body: totals.map(t => [ t.name, t.unit, t.qty, t.opened ]),
    styles: { fontSize: 10, cellPadding: 6 },
    headStyles: { fillColor: [67, 160, 71] }
  });

  // Save
  doc.save(`usage_report_${new Date().toISOString().slice(0,10)}.pdf`);
};

export const generateAuditReportPDF = (logs = [], { title = 'Audit Logs', generatedByUser = null, dateRange = null } = {}) => {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Chemsphere', 40, 40);
  doc.setFontSize(14);
  doc.text(title, 40, 65);

  const meta = [
    `Generated: ${new Date().toLocaleString()}`,
    `By: ${getUserDisplay(generatedByUser)}`,
    dateRange ? `Range: ${dateRange}` : null
  ].filter(Boolean).join('  •  ');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(meta, 40, 82);

  // Summary stats
  const total = logs.length;
  const byAction = logs.reduce((acc, l) => {
    const a = (l.action || 'other').toLowerCase();
    acc[a] = (acc[a] || 0) + 1;
    return acc;
  }, {});
  const summary = `Total: ${total}  •  Add: ${byAction.add || 0}  •  Update: ${byAction.update || 0}  •  Delete: ${byAction.delete || 0}  •  Other: ${total - ((byAction.add||0)+(byAction.update||0)+(byAction.delete||0))}`;

  doc.setFontSize(12);
  doc.text(summary, 40, 105);

  // Table: Audit details
  autoTable(doc, {
    startY: 125,
    head: [[ 'Date', 'Action', 'Type', 'Item', 'User', 'Details' ]],
    body: logs.map(l => [
      new Date(l.timestamp || l.created_at || l.createdAt).toLocaleString(),
      l.action || '—',
      l.type || '—',
      l.item_name || l.itemName || '—',
      l.user_name || l.user || l.userName || '—',
      l.details ? JSON.stringify(l.details) : ''
    ]),
    styles: { fontSize: 9, cellPadding: 6, valign: 'top' },
    headStyles: { fillColor: [121, 85, 72] },
    columnStyles: { 5: { cellWidth: 180 } },
    didDrawPage: () => {
      const pageCount = doc.internal.getNumberOfPages();
      const page = doc.internal.getCurrentPageInfo().pageNumber;
      doc.setFontSize(9);
      doc.text(`Page ${page} of ${pageCount}`, pageWidth - 80, doc.internal.pageSize.getHeight() - 20);
    }
  });

  doc.save(`audit_logs_${new Date().toISOString().slice(0,10)}.pdf`);
};
