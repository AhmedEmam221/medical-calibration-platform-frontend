/**
 * Centralised demo fixtures. Everything here is fictional and used ONLY when
 * VITE_DEMO_MODE=true. Objects are seeded through the same mock workflow
 * functions the UI calls, so reports, reviews, certificates and notifications
 * stay internally consistent.
 */
import type { ReportContentPayload, Role } from '../types/api';
import { addMonths } from '../utils/format';
import { ROLE_LABELS } from '../utils/status';
import { addDaysIso, MockStore, type UserRow } from './store';
import { mockAdminDashboard } from './auth';
import { createRequest, acknowledgeRequest, seedScheduleRequest, assignEngineer, cancelRequest, startTask } from './requests';
import { createReport, submitReport, startReview, reviewReport, finalApproval } from './reports';

export const DEMO_PASSWORD = 'Demo123!';

export interface DemoAccount {
  role: Role;
  name: string;
  email: string;
  description: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    role: 'admin',
    name: 'Omar Khaled',
    email: 'admin@demo.medcalibrate.test',
    description: 'Full oversight, review and final approval',
  },
  {
    role: 'customer_service',
    name: 'Layla Mansour',
    email: 'ops@demo.medcalibrate.test',
    description: 'Acknowledge, schedule and assign requests',
  },
  {
    role: 'field_engineer',
    name: 'Karim Nabil',
    email: 'engineer@demo.medcalibrate.test',
    description: 'Start field work and submit reports (stands in for the Flutter app)',
  },
  {
    role: 'technical_reviewer',
    name: 'Dr. Salma Farid',
    email: 'reviewer@demo.medcalibrate.test',
    description: 'Technical review queue: approve or return reports',
  },
  {
    role: 'final_approver',
    name: 'Hossam El-Din',
    email: 'approver@demo.medcalibrate.test',
    description: 'Final approval queue: releases certificates',
  },
  {
    role: 'customer',
    name: 'Dr. Nadia Fahmy',
    email: 'customer@demo.medcalibrate.test',
    description: 'Nile Care Hospital portal (sees only its own data)',
  },
  {
    role: 'customer',
    name: 'Tarek Shawky',
    email: 'customer2@demo.medcalibrate.test',
    description: 'Delta Diagnostics Center portal (isolation check)',
  },
];

function measurement(
  parameter_name: string,
  unit: string | null,
  reference_value: number | null,
  measured_value: number,
  tolerance_min: number | null,
  tolerance_max: number | null,
  remarks: string | null = null,
) {
  return { parameter_name, unit, reference_value, measured_value, tolerance_min, tolerance_max, remarks };
}

function content(
  calibrationDate: string,
  result: 'PASS' | 'FAIL' | 'INCONCLUSIVE',
  summary: string,
  measurements: ReturnType<typeof measurement>[],
  standards: ReportContentPayload['standards_used'] = undefined,
): ReportContentPayload {
  return {
    calibration_date: calibrationDate,
    next_due_date: addMonths(calibrationDate, 12),
    overall_result: result,
    summary,
    environmental_conditions: { temperature_c: 22.5, humidity_percent: 45 },
    standards_used: standards ?? [
      {
        name: 'Fluke Biomedical ESA620 Electrical Safety Analyzer',
        certificate_number: 'STD-ESA620-2026-014',
        valid_until: addMonths(calibrationDate, 8),
      },
    ],
    measurements,
  };
}

export function seedDemoStore(): MockStore {
  const store = new MockStore();
  const today = new Date();
  const due = (days: number) => addDaysIso(days, today);

  /* ------------------------------ Organizations ------------------------------ */
  const company = store.seedOrganization({
    name: 'Northstar Calibration Labs',
    type: 'calibration_company',
    code: 'NCL',
    email: 'hello@northstar-calib.test',
    phone: '+20 2 2555 0190',
    address: '18 El-Salam Medical Park, Heliopolis',
    city: 'Cairo',
    country: 'Egypt',
    contact_person: 'Layla Mansour',
  });
  const nch = store.seedOrganization({
    name: 'Nile Care Hospital',
    type: 'customer',
    code: 'NCH',
    email: 'quality@nilecare.test',
    phone: '+20 2 2530 4400',
    address: '7 Corniche Medical District',
    city: 'Cairo',
    country: 'Egypt',
    contact_person: 'Dr. Nadia Fahmy',
  });
  const ddc = store.seedOrganization({
    name: 'Delta Diagnostics Center',
    type: 'customer',
    code: 'DDC',
    email: 'quality@delta-dx.test',
    phone: '+20 3 4290 7700',
    address: '14 Smouha Medical District',
    city: 'Alexandria',
    country: 'Egypt',
    contact_person: 'Tarek Shawky',
  });

  /* --------------------------------- Branches -------------------------------- */
  const nchMain = store.seedBranch({
    organization_id: nch.id,
    name: 'Gezira Main Campus',
    code: 'NCH-MAIN',
    address: '7 Corniche Medical District, Gezira',
    city: 'Cairo',
    phone: '+20 2 2530 4401',
    contact_person: 'Dr. Nadia Fahmy',
  });
  const nchMaadi = store.seedBranch({
    organization_id: nch.id,
    name: 'Maadi Outpatient Clinic',
    code: 'NCH-MAADI',
    address: '23 Road 9, Maadi',
    city: 'Cairo',
    phone: '+20 2 2402 8800',
    contact_person: 'Dr. Sherif Kamal',
  });
  const ddcMain = store.seedBranch({
    organization_id: ddc.id,
    name: 'Smouha Reference Lab',
    code: 'DDC-MAIN',
    address: '14 Smouha Medical District',
    city: 'Alexandria',
    phone: '+20 3 4290 7701',
    contact_person: 'Tarek Shawky',
  });

  /* -------------------------------- Categories ------------------------------- */
  const catMonitors = store.seedCategory('Patient Monitors', 'Bedside and transport vital-signs monitors.');
  const catPumps = store.seedCategory('Infusion Pumps', 'Volumetric infusion pumps and syringe drivers.');
  const catVentilators = store.seedCategory('Ventilators', 'ICU and transport mechanical ventilators.');
  const catDefib = store.seedCategory('Defibrillators', 'Manual defibrillators, AED units and pacing systems.');
  const catEcg = store.seedCategory('ECG & Cardiology', 'Electrocardiographs and stress-test systems.');
  const catLab = store.seedCategory('Laboratory Analyzers', 'Clinical chemistry and hematology analyzers.');
  const catCentrifuge = store.seedCategory('Centrifuges', 'Benchtop and floor-standing laboratory centrifuges.');
  const catSterilizer = store.seedCategory('Autoclaves & Sterilizers', 'Steam sterilizers for surgical instruments.');
  const catImaging = store.seedCategory('Diagnostic Imaging', 'Ultrasound and mobile imaging systems.');

  /* ----------------------------------- Users --------------------------------- */
  const staffOrgIds = [company.id];
  store.seedUser({
    name: 'Omar Khaled',
    email: 'admin@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'admin',
    role_label: ROLE_LABELS.admin,
    phone: '+20 100 000 0101',
    job_title: 'Platform Administrator',
    organization_id: company.id,
    organization_ids: staffOrgIds,
  });
  const ops = store.seedUser({
    name: 'Layla Mansour',
    email: 'ops@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'customer_service',
    role_label: ROLE_LABELS.customer_service,
    phone: '+20 100 000 0102',
    job_title: 'Operations Coordinator',
    organization_id: company.id,
    organization_ids: staffOrgIds,
  });
  const engineer1 = store.seedUser({
    name: 'Karim Nabil',
    email: 'engineer@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'field_engineer',
    role_label: ROLE_LABELS.field_engineer,
    phone: '+20 100 000 0103',
    job_title: 'Senior Field Service Engineer',
    organization_id: company.id,
    organization_ids: staffOrgIds,
  });
  const engineer2 = store.seedUser({
    name: 'Youssef Adel',
    email: 'engineer2@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'field_engineer',
    role_label: ROLE_LABELS.field_engineer,
    phone: '+20 100 000 0104',
    job_title: 'Field Service Engineer',
    organization_id: company.id,
    organization_ids: staffOrgIds,
  });
  const reviewer = store.seedUser({
    name: 'Dr. Salma Farid',
    email: 'reviewer@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'technical_reviewer',
    role_label: ROLE_LABELS.technical_reviewer,
    phone: '+20 100 000 0105',
    job_title: 'Technical Reviewer',
    organization_id: company.id,
    organization_ids: staffOrgIds,
  });
  const approver = store.seedUser({
    name: 'Hossam El-Din',
    email: 'approver@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'final_approver',
    role_label: ROLE_LABELS.final_approver,
    phone: '+20 100 000 0106',
    job_title: 'Final Approver',
    organization_id: company.id,
    organization_ids: staffOrgIds,
  });
  const nadia = store.seedUser({
    name: 'Dr. Nadia Fahmy',
    email: 'customer@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'customer',
    role_label: ROLE_LABELS.customer,
    phone: '+20 100 000 0201',
    job_title: 'Biomedical Engineering Director',
    organization_id: nch.id,
    branch_id: nchMain.id,
    organization_ids: [nch.id],
  });
  const tarek = store.seedUser({
    name: 'Tarek Shawky',
    email: 'customer2@demo.medcalibrate.test',
    password: DEMO_PASSWORD,
    role: 'customer',
    role_label: ROLE_LABELS.customer,
    phone: '+20 100 000 0202',
    job_title: 'Laboratory Quality Manager',
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    organization_ids: [ddc.id],
  });

  /* --------------------------------- Equipment ------------------------------- */
  const eqIcuMonitor = store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMain.id,
    category_id: catMonitors.id,
    name: 'ICU Bedside Monitor 01',
    manufacturer: 'Philips',
    model: 'IntelliVue MX450',
    serial_number: 'NCH-PM-0001',
    asset_tag: 'NCH-AST-0001',
    calibration_interval_months: 12,
    last_calibration_date: due(-355),
    next_calibration_due_date: due(10),
    equipment_operational_status: 'operational',
    notes: 'ICU bed 1 shared monitor. Due for renewal soon.',
  });
  const eqInfusion = store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMain.id,
    category_id: catPumps.id,
    name: 'Infusion Pump IP-204',
    manufacturer: 'B. Braun',
    model: 'Infusomat Space',
    serial_number: 'NCH-IP-0204',
    asset_tag: 'NCH-AST-0204',
    calibration_interval_months: 12,
    last_calibration_date: due(-390),
    next_calibration_due_date: due(-25),
    equipment_operational_status: 'operational',
    notes: 'Overdue annual calibration flagged during ICU rounds.',
  });
  const eqVentilator = store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMain.id,
    category_id: catVentilators.id,
    name: 'ICU Ventilator V-300',
    manufacturer: 'Dräger',
    model: 'Savina 300',
    serial_number: 'NCH-VN-0300',
    asset_tag: 'NCH-AST-0300',
    calibration_interval_months: 12,
    last_calibration_date: due(-285),
    next_calibration_due_date: due(80),
    equipment_operational_status: 'maintenance',
    notes: 'Preventive maintenance in progress; calibration visit scheduled.',
  });
  const eqDefib = store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMain.id,
    category_id: catDefib.id,
    name: 'Crash Cart Defibrillator D-07',
    manufacturer: 'Zoll',
    model: 'R Series Plus',
    serial_number: 'NCH-DF-0007',
    asset_tag: 'NCH-AST-0007',
    calibration_interval_months: 12,
    last_calibration_date: due(-420),
    next_calibration_due_date: due(-45),
    equipment_operational_status: 'out_of_service',
    notes: 'Out of service pending biomedical safety clearance. Certificate issuance never changes operational status automatically.',
  });
  const eqEcg = store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMain.id,
    category_id: catEcg.id,
    name: '12-Lead ECG Cart ECG-12',
    manufacturer: 'GE Healthcare',
    model: 'MAC 2000',
    serial_number: 'NCH-ECG-0012',
    asset_tag: 'NCH-AST-0012',
    calibration_interval_months: 12,
    last_calibration_date: due(-425),
    next_calibration_due_date: due(-40),
    equipment_operational_status: 'operational',
    notes: 'Outpatient cardiology clinic.',
  });
  const eqSyringe = store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMaadi.id,
    category_id: catPumps.id,
    name: 'Syringe Pump SP-118',
    manufacturer: 'Fresenius Kabi',
    model: 'Injectomat Agilia',
    serial_number: 'NCH-SP-0118',
    asset_tag: 'NCH-AST-0118',
    calibration_interval_months: 12,
    last_calibration_date: due(-300),
    next_calibration_due_date: due(55),
    equipment_operational_status: 'operational',
    notes: 'Outpatient treatment room.',
  });
  const eqOutpatientMonitor = store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMaadi.id,
    category_id: catMonitors.id,
    name: 'Outpatient Monitor M-08',
    manufacturer: 'GE Healthcare',
    model: 'CARESCAPE B450',
    serial_number: 'NCH-PM-0008',
    asset_tag: 'NCH-AST-0008',
    calibration_interval_months: 12,
    last_calibration_date: due(-210),
    next_calibration_due_date: due(150),
    equipment_operational_status: 'operational',
    notes: 'Maadi outpatient monitoring room.',
  });
  store.seedEquipment({
    organization_id: nch.id,
    branch_id: nchMain.id,
    category_id: catSterilizer.id,
    name: 'Sterile Processing Autoclave ST-02',
    manufacturer: 'Tuttnauer',
    model: '5075 ELC',
    serial_number: 'NCH-ST-0002',
    asset_tag: 'NCH-AST-0002',
    calibration_interval_months: 12,
    last_calibration_date: due(-345),
    next_calibration_due_date: due(20),
    equipment_operational_status: 'maintenance',
    notes: 'Awaiting door gasket replacement before calibration.',
  });
  const eqChemistry = store.seedEquipment({
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    category_id: catLab.id,
    name: 'Chemistry Analyzer CA-500',
    manufacturer: 'Roche',
    model: 'cobas c 501',
    serial_number: 'DDC-CA-0500',
    asset_tag: 'DDC-AST-0500',
    calibration_interval_months: 12,
    last_calibration_date: due(-343),
    next_calibration_due_date: due(22),
    equipment_operational_status: 'operational',
    notes: 'Clinical chemistry bench. Accreditation audit upcoming.',
  });
  const eqHematology = store.seedEquipment({
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    category_id: catLab.id,
    name: 'Hematology Analyzer HA-300',
    manufacturer: 'Sysmex',
    model: 'XN-550',
    serial_number: 'DDC-HA-0300',
    asset_tag: 'DDC-AST-0300',
    calibration_interval_months: 12,
    last_calibration_date: due(-255),
    next_calibration_due_date: due(110),
    equipment_operational_status: 'operational',
    notes: 'Hematology bench A.',
  });
  const eqCentrifuge = store.seedEquipment({
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    category_id: catCentrifuge.id,
    name: 'Benchtop Centrifuge C-12',
    manufacturer: 'Eppendorf',
    model: '5810 R',
    serial_number: 'DDC-CF-0012',
    asset_tag: 'DDC-AST-0012',
    calibration_interval_months: 12,
    last_calibration_date: due(-393),
    next_calibration_due_date: due(-28),
    equipment_operational_status: 'operational',
    notes: 'Sample preparation room. Report returned for correction.',
  });
  const eqSterilizer = store.seedEquipment({
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    category_id: catSterilizer.id,
    name: 'Steam Sterilizer ST-40',
    manufacturer: 'Tuttnauer',
    model: '5075 ELC',
    serial_number: 'DDC-ST-0040',
    asset_tag: 'DDC-AST-0040',
    calibration_interval_months: 12,
    last_calibration_date: due(-250),
    next_calibration_due_date: due(140),
    equipment_operational_status: 'maintenance',
    notes: 'Gasket replaced; awaiting final approval of the calibration report.',
  });
  const eqUltrasound = store.seedEquipment({
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    category_id: catImaging.id,
    name: 'Ultrasound System US-7',
    manufacturer: 'Siemens Healthineers',
    model: 'Acuson Sequoia',
    serial_number: 'DDC-US-0007',
    asset_tag: 'DDC-AST-0007',
    calibration_interval_months: 12,
    last_calibration_date: due(-365),
    next_calibration_due_date: due(4),
    equipment_operational_status: 'operational',
    notes: 'Shared imaging suite at the reference lab.',
  });

  // A few documents (metadata only; downloads in demo mode are labelled placeholders).
  store.seedDocument({
    equipment_id: eqIcuMonitor.id,
    title: 'Operator Manual — IntelliVue MX450',
    document_type: 'manual',
    original_name: 'intellivue-mx450-operator-manual.pdf',
    mime_type: 'application/pdf',
    file_size: 1_482_000,
    uploaded_by_id: ops.id,
  });
  store.seedDocument({
    equipment_id: eqChemistry.id,
    title: 'Roche cobas c 501 Service Manual',
    document_type: 'manual',
    original_name: 'cobas-c501-service-manual.pdf',
    mime_type: 'application/pdf',
    file_size: 2_915_400,
    uploaded_by_id: ops.id,
  });

  /* -------------------------------- Requests --------------------------------- */
  const calibratedDate = (daysAgo: number) => addDaysIso(-daysAgo, today);

  // 1) NEW — NCH ICU monitor
  createRequest(store, nadia, {
    branch_id: nchMain.id,
    equipment_ids: [eqIcuMonitor.id],
    priority: 'HIGH',
    description: 'Annual preventive calibration for the ICU bedside monitor ahead of the winter census.',
  });

  // 2) UNDER_REVIEW — NCH syringe pump
  const reqReview = createRequest(store, nadia, {
    branch_id: nchMaadi.id,
    equipment_ids: [eqSyringe.id],
    priority: 'NORMAL',
    description: 'Six-month calibration check for the outpatient treatment room syringe pump.',
  });
  acknowledgeRequest(store, ops, reqReview.id);

  // 3) CANCELLED by customer — DDC ultrasound
  const reqCancelled = createRequest(store, tarek, {
    branch_id: ddcMain.id,
    equipment_ids: [eqUltrasound.id],
    priority: 'LOW',
    description: 'Annual calibration of the reference lab ultrasound system.',
  });
  acknowledgeRequest(store, ops, reqCancelled.id);
  cancelRequest(store, tarek, reqCancelled.id, 'Calibration deferred until the new imaging suite opens.');

  // 4) SCHEDULED (no engineer yet) — DDC chemistry analyzer
  const reqUnassigned = createRequest(store, tarek, {
    branch_id: ddcMain.id,
    equipment_ids: [eqChemistry.id],
    priority: 'HIGH',
    description: 'Calibration of the chemistry analyzer ahead of the accreditation audit.',
  });
  acknowledgeRequest(store, ops, reqUnassigned.id);
  seedScheduleRequest(store, ops, reqUnassigned.id, {
    scheduled_date: due(7),
    start_time: '09:00',
    end_time: '11:00',
    location: 'Clinical Chemistry Lab, Ground Floor',
    notes: 'Visitor badge required from reception.',
  });

  // 5) SCHEDULED (Karim assigned) — NCH ventilator
  const reqScheduled = createRequest(store, nadia, {
    branch_id: nchMain.id,
    equipment_ids: [eqVentilator.id],
    priority: 'NORMAL',
    description: 'Preventive calibration of the ICU ventilator after maintenance completion.',
  });
  acknowledgeRequest(store, ops, reqScheduled.id);
  seedScheduleRequest(store, ops, reqScheduled.id, {
    scheduled_date: due(3),
    start_time: '10:00',
    end_time: '12:00',
    location: 'ICU, Bed 4',
    notes: 'Coordinate with the ICU charge nurse.',
  });
  assignEngineer(store, ops, reqScheduled.id, {
    engineer_id: engineer1.id,
    notes: 'Primary engineer for ICU ventilators.',
  });

  // 6) IN_PROGRESS with DRAFT report — DDC hematology analyzer (Karim)
  const reqInProgress = createRequest(store, ops, {
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    equipment_ids: [eqHematology.id],
    priority: 'NORMAL',
    description: 'Routine calibration requested on behalf of the laboratory quality manager.',
  });
  acknowledgeRequest(store, ops, reqInProgress.id);
  seedScheduleRequest(store, ops, reqInProgress.id, {
    scheduled_date: due(0),
    start_time: '08:30',
    end_time: '10:00',
    location: 'Hematology Bench A',
  });
  assignEngineer(store, ops, reqInProgress.id, { engineer_id: engineer1.id });
  startTask(store, engineer1, reqInProgress.id);
  const draftDate = calibratedDate(0);
  createReport(store, engineer1, reqInProgress.id, {
    equipment_id: eqHematology.id,
    ...content(
      draftDate,
      'PASS',
      'Draft in progress: control materials and linearity checks completed on bench A. Pending final review of the platelet channel before submission.',
      [
        measurement('Leukocyte count (control)', '10^9/L', 6.5, 6.42, 5.5, 7.5),
        measurement('Erythrocyte count (control)', '10^12/L', 4.8, 4.78, 4.4, 5.2),
        measurement('Hemoglobin (control)', 'g/dL', 14.2, 14.1, 13.5, 14.8),
        measurement('Platelet count (control)', '10^9/L', 250, 246, 220, 280),
      ],
    ),
  });

  // 7) REPORT_SUBMITTED — NCH infusion pump (Youssef)
  const reqSubmitted = createRequest(store, nadia, {
    branch_id: nchMain.id,
    equipment_ids: [eqInfusion.id],
    priority: 'URGENT',
    description: 'Overdue calibration for the ICU infusion pump; device flagged during morning rounds.',
  });
  acknowledgeRequest(store, ops, reqSubmitted.id);
  seedScheduleRequest(store, ops, reqSubmitted.id, {
    scheduled_date: due(-2),
    start_time: '09:00',
    end_time: '10:00',
    location: 'ICU Equipment Room',
  });
  assignEngineer(store, ops, reqSubmitted.id, { engineer_id: engineer2.id });
  startTask(store, engineer2, reqSubmitted.id);
  const submittedDate = calibratedDate(2);
  const submittedReport = createReport(store, engineer2, reqSubmitted.id, {
    equipment_id: eqInfusion.id,
    ...content(
      submittedDate,
      'PASS',
      'Flow rate, occlusion alarm pressure and delivered volume verified against the manufacturer specification. Unit released back to the ward after calibration.',
      [
        measurement('Flow rate accuracy (25 mL/h)', 'mL/h', 25, 24.6, 24, 26),
        measurement('Occlusion alarm pressure', 'kPa', 120, 118.5, 108, 132),
        measurement('Delivered volume (1 hour)', 'mL', 100, 99.2, 95, 105),
      ],
    ),
  });
  submitReport(store, engineer2, submittedReport.id, { idempotency_key: 'seed-infusion-pump-v1' });

  // 8) TECHNICAL_REVIEW — NCH outpatient monitor (Youssef, claimed by Salma)
  const reqTechReview = createRequest(store, nadia, {
    branch_id: nchMaadi.id,
    equipment_ids: [eqOutpatientMonitor.id],
    priority: 'NORMAL',
    description: 'Annual calibration of the Maadi outpatient clinic patient monitor.',
  });
  acknowledgeRequest(store, ops, reqTechReview.id);
  seedScheduleRequest(store, ops, reqTechReview.id, {
    scheduled_date: due(-3),
    start_time: '11:00',
    end_time: '12:30',
    location: 'Outpatient monitoring room',
  });
  assignEngineer(store, ops, reqTechReview.id, { engineer_id: engineer2.id });
  startTask(store, engineer2, reqTechReview.id);
  const techReviewDate = calibratedDate(3);
  const techReviewReport = createReport(store, engineer2, reqTechReview.id, {
    equipment_id: eqOutpatientMonitor.id,
    ...content(
      techReviewDate,
      'PASS',
      'ECG amplitude, pulse oximetry accuracy and non-invasive blood pressure were verified with a patient simulator across the clinical range.',
      [
        measurement('ECG amplitude (1 mV calibration)', 'mV', 1, 0.99, 0.95, 1.05),
        measurement('SpO2 accuracy (98%)', '%', 98, 97.5, 96, 100),
        measurement('NIBP pressure (120 mmHg)', 'mmHg', 120, 121, 115, 125),
      ],
    ),
  });
  submitReport(store, engineer2, techReviewReport.id, { idempotency_key: 'seed-outpatient-monitor-v1' });
  startReview(store, reviewer, techReviewReport.id);

  // 9) TECHNICALLY_APPROVED — DDC steam sterilizer (awaiting final approval)
  const reqTechApproved = createRequest(store, ops, {
    organization_id: ddc.id,
    branch_id: ddcMain.id,
    equipment_ids: [eqSterilizer.id],
    priority: 'NORMAL',
    description: 'Calibration of the steam sterilizer following chamber door gasket replacement.',
  });
  acknowledgeRequest(store, ops, reqTechApproved.id);
  seedScheduleRequest(store, ops, reqTechApproved.id, {
    scheduled_date: due(-4),
    start_time: '13:00',
    end_time: '14:30',
    location: 'Central Sterile Services Department',
  });
  assignEngineer(store, ops, reqTechApproved.id, { engineer_id: engineer2.id });
  startTask(store, engineer2, reqTechApproved.id);
  const sterilizerDate = calibratedDate(4);
  const techApprovedReport = createReport(store, engineer2, reqTechApproved.id, {
    equipment_id: eqSterilizer.id,
    ...content(
      sterilizerDate,
      'PASS',
      'Chamber temperature distribution, cycle holding time and pressure were verified after the gasket replacement. No steam leaks detected.',
      [
        measurement('Sterilization temperature', '°C', 134, 134.3, 133, 135.5),
        measurement('Cycle holding time', 'min', 4, 4.1, 3.8, 4.5),
        measurement('Chamber pressure', 'bar', 2.1, 2.12, 2, 2.2),
      ],
    ),
  });
  submitReport(store, engineer2, techApprovedReport.id, { idempotency_key: 'seed-sterilizer-v1' });
  startReview(store, reviewer, techApprovedReport.id);
  reviewReport(store, reviewer, techApprovedReport.id, {
    decision: 'approve',
    comments: 'Temperature and pressure traces are within tolerance; holding time verified with an independent data logger.',
  });

  // 10) CERTIFICATE_ISSUED — NCH multi-item request (defibrillator + ECG cart)
  const reqCertified = createRequest(store, nadia, {
    branch_id: nchMain.id,
    equipment_ids: [eqDefib.id, eqEcg.id],
    priority: 'HIGH',
    description: 'Combined annual calibration for the crash-cart defibrillator and the outpatient ECG cart.',
  });
  acknowledgeRequest(store, ops, reqCertified.id);
  seedScheduleRequest(store, ops, reqCertified.id, {
    scheduled_date: due(-5),
    start_time: '09:00',
    end_time: '12:00',
    location: 'Biomedical Engineering Workshop',
  });
  assignEngineer(store, ops, reqCertified.id, { engineer_id: engineer1.id });
  startTask(store, engineer1, reqCertified.id);
  const workshopDate = calibratedDate(5);

  const defibReport = createReport(store, engineer1, reqCertified.id, {
    equipment_id: eqDefib.id,
    ...content(
      workshopDate,
      'PASS',
      'Energy delivery at 50 J and 200 J, synchronised cardioversion delay and leakage current verified. Defibrillator remains out of service until the hospital biomedical team documents safety clearance.',
      [
        measurement('Energy delivery (50 J setting)', 'J', 50, 49.2, 47.5, 52.5),
        measurement('Energy delivery (200 J setting)', 'J', 200, 197.5, 190, 210),
        measurement('Synchronised cardioversion delay', 'ms', 10, 11.5, 0, 20),
        measurement('Patient leakage current', 'µA', 10, 6.8, 0, 50),
      ],
      [
        {
          name: 'Fluke Biomedical Impulse 7000DP Defibrillator Analyzer',
          certificate_number: 'STD-IMP7000-2026-021',
          valid_until: addMonths(workshopDate, 7),
        },
        {
          name: 'Fluke Biomedical ESA620 Electrical Safety Analyzer',
          certificate_number: 'STD-ESA620-2026-014',
          valid_until: addMonths(workshopDate, 8),
        },
      ],
    ),
  });
  submitReport(store, engineer1, defibReport.id, { idempotency_key: 'seed-defibrillator-v1' });
  startReview(store, reviewer, defibReport.id);
  reviewReport(store, reviewer, defibReport.id, {
    decision: 'approve',
    comments: 'Energy output and synchronised delay are within tolerance. Leakage current acceptable.',
  });
  finalApproval(store, approver, defibReport.id, {
    decision: 'approve',
    comments: 'Approved for certificate release. Operational status remains out of service pending hospital safety clearance.',
  });

  const ecgReport = createReport(store, engineer1, reqCertified.id, {
    equipment_id: eqEcg.id,
    ...content(
      workshopDate,
      'PASS',
      'Amplitude accuracy, heart-rate accuracy and common-mode rejection verified with an ECG simulator. All leads and the patient cable passed inspection.',
      [
        measurement('Amplitude accuracy (1 mV)', 'mV', 1, 1.01, 0.95, 1.05),
        measurement('Heart rate accuracy (60 bpm)', 'bpm', 60, 60.4, 57, 63),
        measurement('Common-mode rejection ratio', 'dB', 90, 92, 85, 100),
      ],
    ),
  });
  submitReport(store, engineer1, ecgReport.id, { idempotency_key: 'seed-ecg-cart-v1' });
  startReview(store, reviewer, ecgReport.id);
  reviewReport(store, reviewer, ecgReport.id, {
    decision: 'approve',
    comments: 'Waveform amplitudes, rate accuracy and common-mode rejection meet the acceptance criteria.',
  });
  finalApproval(store, approver, ecgReport.id, { decision: 'approve', comments: 'Approved for release.' });

  // 11) RETURNED_FOR_CORRECTION — DDC centrifuge (Karim, returned by Salma)
  const reqReturned = createRequest(store, tarek, {
    branch_id: ddcMain.id,
    equipment_ids: [eqCentrifuge.id],
    priority: 'HIGH',
    description: 'Overdue calibration of the benchtop centrifuge used for sample preparation.',
  });
  acknowledgeRequest(store, ops, reqReturned.id);
  seedScheduleRequest(store, ops, reqReturned.id, {
    scheduled_date: due(-1),
    start_time: '14:00',
    end_time: '15:00',
    location: 'Sample Preparation Room',
  });
  assignEngineer(store, ops, reqReturned.id, { engineer_id: engineer1.id });
  startTask(store, engineer1, reqReturned.id);
  const centrifugeDate = calibratedDate(1);
  const returnedReport = createReport(store, engineer1, reqReturned.id, {
    equipment_id: eqCentrifuge.id,
    ...content(
      centrifugeDate,
      'FAIL',
      'Low-speed and timer checks passed. The high-speed check recorded 12,400 rpm against a 14,000 rpm set point; the deviation is reported for technical review.',
      [
        measurement('Speed accuracy (1,000 rpm setting)', 'rpm', 1000, 985, 950, 1050),
        measurement('Speed accuracy (14,000 rpm setting)', 'rpm', 14000, 12400, 13500, 14500, 'Reading below the acceptable range.'),
        measurement('Timer accuracy (10 min)', 's', 600, 601, 590, 610),
      ],
    ),
  });
  submitReport(store, engineer1, returnedReport.id, { idempotency_key: 'seed-centrifuge-v1' });
  startReview(store, reviewer, returnedReport.id);
  reviewReport(store, reviewer, returnedReport.id, {
    decision: 'return',
    comments:
      'The high-speed reading (12,400 rpm) is below the 13,500 rpm minimum. Inspect the rotor and tachometer, repeat the measurement and resubmit a corrected report.',
  });

  return store;
}

/** Small sanity helper used by tests to make sure the demo store is fully seeded. */
export function demoStoreSummary(store: MockStore) {
  const admin = store.users.find((u) => u.role === 'admin') as UserRow;
  return {
    organizations: store.organizations.length,
    branches: store.branches.length,
    users: store.users.length,
    equipment: store.equipment.length,
    requests: store.requests.length,
    reports: store.reports.length,
    certificates: store.certificates.length,
    adminOpenRequests: mockAdminDashboard(store, admin).requests.open,
  };
}
