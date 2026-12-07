import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import { Platform } from 'react-native';

import type { MedicalRecord } from '@/lib/api';
import { formatLongDate, formatTime } from '@/lib/format';

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function dateLabel(value?: string) {
  if (!value) return '';
  const date = value.slice(0, 10);
  return Number.isNaN(new Date(`${date}T00:00:00`).getTime()) ? value : formatLongDate(date);
}

function field(label: string, value?: string) {
  if (!value?.trim()) return '';
  return `<div class="field"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(value)}</div></div>`;
}

function section(title: string, content: string) {
  return content ? `<section><h2>${escapeHtml(title)}</h2>${content}</section>` : '';
}

function absoluteFileUri(uri: string) {
  const parsedUri = uri.startsWith('/') ? new URL(uri, 'file:///') : new URL(uri);
  if (parsedUri.protocol !== 'file:') {
    throw new Error('The CliniX logo was not saved as a local file.');
  }
  return parsedUri.href;
}

function buildHtml(record: MedicalRecord, logoUri: string) {
  const patientName = [record.patient?.firstName, record.patient?.lastName].filter(Boolean).join(' ') || 'Patient';
  const clinicianName = [
    record.staff?.staffRole === 'doctor' ? 'Dr.' : '',
    record.staff?.firstName,
    record.staff?.lastName,
  ].filter(Boolean).join(' ');
  const appointment = record.appointment;
  const patientInfo = [
    field('Patient', patientName),
    field('Date of birth', dateLabel(record.patient?.dateOfBirth)),
    field('Gender', record.patient?.gender),
    field('Phone', record.patient?.phoneNumber),
    field('Email', record.patient?.emailAddress),
    field('Address', record.patient?.address),
  ].join('');
  const visitInfo = [
    field('Appointment date', dateLabel(appointment?.date)),
    appointment?.time ? field('Appointment time', formatTime(appointment.time)) : '',
    field('Reason for visit', appointment?.reason),
    field('Clinician', clinicianName),
    field('Record date', dateLabel(record.dateRecorded)),
  ].join('');
  const clinicalSummary = [
    field('Symptoms', record.symptoms),
    field('Clinical notes', record.notes),
    field('Treatment and care plan', record.treatment),
  ].join('');
  const medicationNotes = record.medications?.length
    ? `<p class="notice">These medication notes are for clinical reference and are not prescriptions.</p>
       <ul>${record.medications.map((medication) => `<li>${escapeHtml(medication)}</li>`).join('')}</ul>`
    : '';
  const generatedDate = new Date().toLocaleDateString();

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CliniX medical record - ${escapeHtml(patientName)}</title>
    <style>
      @page { size: A4; margin: 18mm; }
      * { box-sizing: border-box; }
      body { margin: 0; color: #202b3b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; font-size: 11pt; line-height: 1.5; }
      header { display: flex; align-items: center; gap: 12px; padding-bottom: 16px; border-bottom: 2px solid #dbe5ef; }
      header img { width: 42px; height: 56px; object-fit: contain; }
      .brand { display: flex; flex-direction: column; gap: 1px; }
      .brand-name { color: #246da4; font-size: 19pt; font-weight: 700; letter-spacing: .3px; }
      .brand-subtitle { color: #64748b; font-size: 9pt; }
      .document-title { margin: 22px 0 4px; color: #15263c; font-size: 22pt; line-height: 1.2; }
      .document-meta { margin: 0 0 18px; color: #64748b; font-size: 9pt; }
      section { margin: 0 0 16px; padding: 14px 16px; border: 1px solid #dbe5ef; border-radius: 9px; }
      h2 { margin: 0 0 12px; color: #246da4; font-size: 12pt; page-break-after: avoid; }
      .field { margin: 0 0 10px; }
      .field:last-child { margin-bottom: 0; }
      .label { margin-bottom: 2px; color: #64748b; font-size: 8pt; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; }
      .value { color: #202b3b; white-space: pre-wrap; overflow-wrap: anywhere; }
      .notice { margin: 0 0 8px; color: #64748b; font-size: 9pt; }
      ul { margin: 0; padding-left: 20px; }
      li { margin: 0 0 4px; }
      footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid #dbe5ef; color: #64748b; font-size: 8pt; }
    </style>
  </head>
  <body>
    <header>
      <img src="${escapeHtml(logoUri)}" alt="CliniX logo">
      <div class="brand">
        <div class="brand-name">CliniX</div>
        <div class="brand-subtitle">Patient medical record</div>
      </div>
    </header>
    <h1 class="document-title">Medical record</h1>
    <p class="document-meta">Visit date: ${escapeHtml(dateLabel(appointment?.date) || dateLabel(record.dateRecorded))}</p>
    ${section('Patient information', patientInfo)}
    ${section('Visit details', visitInfo)}
    ${section('Clinical summary', clinicalSummary)}
    ${section('Medication notes for prescriber', medicationNotes)}
    <footer>Generated by CliniX on ${escapeHtml(generatedDate)}. This document contains confidential health information.</footer>
  </body>
</html>`;
}

export async function exportMedicalRecord(record: MedicalRecord) {
  const logoAsset = Asset.fromModule(require('@/assets/images/extras/clinix-mark.png'));
  let logoUri = logoAsset.uri;

  if (Platform.OS !== 'web') {
    const downloadedLogo = await logoAsset.downloadAsync();
    if (!downloadedLogo.localUri) {
      throw new Error('The CliniX logo could not be loaded for the medical record.');
    }
    logoUri = `data:image/png;base64,${await new File(absoluteFileUri(downloadedLogo.localUri)).base64()}`;
  }

  const html = buildHtml(record, logoUri);
  if (Platform.OS === 'web') {
    await Print.printToFileAsync({ html });
    return;
  }

  await Print.printAsync({ html });
}
