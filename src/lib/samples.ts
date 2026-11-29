import type { LucideIcon } from 'lucide-react'
import { Activity, Bandage, HeartPulse } from 'lucide-react'
import { Disclaimer, type SimplifyResponse } from './types'

export type Sample = {
  id: string
  title: string
  description: string
  tone: 'rose' | 'blue' | 'amber'
  Icon: LucideIcon
  rawText: string
  cachedResult: SimplifyResponse
  cachedQA: { q: string; a: string; citedText: string }[]
}

export const samples: Sample[] = [
  {
    id: 'cardiac',
    title: 'Heart failure',
    description: 'A new routine after a heart stay',
    tone: 'rose',
    Icon: HeartPulse,
    rawText: `SYNTHETIC DISCHARGE SUMMARY — HEART FAILURE
Patient: Synthetic Example
Admission: 04/12/2026 | Discharge: 04/15/2026

DIAGNOSIS
Heart failure with fluid overload. Breathing and swelling improved with treatment.

MEDICATIONS
Start furosemide 20 mg tablet (water pill to remove extra fluid): Take 1 tablet by mouth every morning.
Continue lisinopril 5 mg tablet (part of your heart failure treatment): Take 1 tablet by mouth once daily.

HOME INSTRUCTIONS
Weigh yourself every morning after using the bathroom. Write down your weight.
Follow a low-salt diet. Limit fluids to 2 liters each day.
Call your doctor if you gain 3 pounds in one day or 5 pounds in one week, have more trouble breathing, or notice more swelling.
Call 911 for severe trouble breathing or chest pain.

FOLLOW-UP
See your cardiology clinic within 7 days. Have blood work checked in 1 week.`,
    cachedResult: {
      summary: 'You were treated for heart failure, which caused extra fluid in your body. Your breathing and swelling got better. Take your medicines as listed, weigh yourself every morning, and keep salt and drinks within the limits in your instructions. See your heart doctor within 7 days.',
      checklist: {
        medications: [
          { name: 'furosemide', plainPurpose: 'Helps your body get rid of extra fluid.', schedule: 'Take 1 tablet every morning.', warnings: [] },
          { name: 'lisinopril', plainPurpose: 'Treats high blood pressure and helps your heart.', schedule: 'Take 1 tablet once a day.', warnings: [] },
        ],
        followUps: [
          { what: 'Cardiology clinic visit', when: 'Within 7 days', where: null, notes: 'Have blood work checked in 1 week.' },
        ],
        redFlags: [
          { symptom: 'Gain 3 pounds in one day or 5 pounds in one week', action: 'Call your doctor.' },
          { symptom: 'More trouble breathing or more swelling', action: 'Call your doctor.' },
          { symptom: 'Severe trouble breathing or chest pain', action: 'Call 911.' },
        ],
      },
      readingLevel: '6th grade',
      disclaimer: Disclaimer,
    },
    cachedQA: [
      { q: 'When should I call my doctor about my weight?', a: 'Call your doctor if you gain 3 pounds in one day or 5 pounds in one week.', citedText: 'Call your doctor if you gain 3 pounds in one day or 5 pounds in one week' },
      { q: 'When is my heart doctor visit?', a: 'Your discharge note says to see your cardiology clinic within 7 days.', citedText: 'See your cardiology clinic within 7 days.' },
    ],
  },
  {
    id: 'diabetes',
    title: 'Diabetes care',
    description: 'Medicine, meals, and blood sugar',
    tone: 'blue',
    Icon: Activity,
    rawText: `SYNTHETIC DISCHARGE SUMMARY — DIABETES
Patient: Synthetic Example
Admission: 05/03/2026 | Discharge: 05/05/2026

DIAGNOSIS
High blood sugar related to type 2 diabetes. Blood sugar improved before discharge.

MEDICATIONS
Continue metformin 500 mg tablet (helps lower blood sugar): Take 1 tablet by mouth with breakfast and dinner.
Start insulin glargine 10 units (helps control blood sugar): Inject under the skin every night at bedtime.

HOME INSTRUCTIONS
Check your blood sugar before breakfast and before dinner. Record each result.
If your blood sugar is below 70 mg/dL, drink 4 ounces of juice and check again in 15 minutes.
Call your clinic if your blood sugar is above 300 mg/dL twice in a row.

FOLLOW-UP
Call the diabetes clinic to schedule a visit within 2 weeks. Bring your blood sugar log.`,
    cachedResult: {
      summary: 'Your blood sugar was high when you came to the hospital and improved with treatment. Take metformin with breakfast and dinner, and use insulin at bedtime as listed. Check your blood sugar before breakfast and dinner and write down each result. Arrange a diabetes clinic visit within 2 weeks.',
      checklist: {
        medications: [
          { name: 'metformin', plainPurpose: 'Helps lower your blood sugar.', schedule: 'Take 1 tablet with breakfast and dinner.', warnings: [] },
          { name: 'insulin glargine', plainPurpose: 'Helps control blood sugar while you sleep.', schedule: 'Inject 10 units under the skin every night at bedtime.', warnings: [] },
        ],
        followUps: [
          { what: 'Diabetes clinic visit', when: 'Within 2 weeks', where: null, notes: 'Bring your blood sugar log.' },
        ],
        redFlags: [
          { symptom: 'Blood sugar below 70 mg/dL', action: 'Drink 4 ounces of juice and check again in 15 minutes.' },
          { symptom: 'Blood sugar above 300 mg/dL twice in a row', action: 'Call your clinic.' },
        ],
      },
      readingLevel: '6th grade',
      disclaimer: Disclaimer,
    },
    cachedQA: [
      { q: 'What should I do if my blood sugar is low?', a: 'If it is below 70 mg/dL, drink 4 ounces of juice and check it again in 15 minutes.', citedText: 'If your blood sugar is below 70 mg/dL, drink 4 ounces of juice and check again in 15 minutes.' },
      { q: 'When should I go to the diabetes clinic?', a: 'Call the diabetes clinic to schedule a visit within 2 weeks. Bring your blood sugar log.', citedText: 'Call the diabetes clinic to schedule a visit within 2 weeks. Bring your blood sugar log.' },
    ],
  },
  {
    id: 'postop',
    title: 'After surgery',
    description: 'Recovery steps after a procedure',
    tone: 'amber',
    Icon: Bandage,
    rawText: `SYNTHETIC DISCHARGE SUMMARY — AFTER SURGERY
Patient: Synthetic Example
Procedure: Right knee replacement | Discharge: 06/18/2026

MEDICATIONS
Take acetaminophen 500 mg tablet: Take 2 tablets by mouth every 8 hours as needed for pain. Do not take more than 6 tablets in 24 hours.
Take aspirin 81 mg tablet to help prevent blood clots: Take 1 tablet by mouth twice daily for 4 weeks.

HOME INSTRUCTIONS
Walk with your walker as shown by physical therapy. Do your home exercises twice each day.
Keep your incision clean and dry. Do not soak in a bath or pool until your surgeon says it is okay.
Call your surgeon for a fever over 101°F, increasing redness around the incision, or drainage.
Call 911 for sudden chest pain or trouble breathing.

FOLLOW-UP
See your orthopedic surgeon in 2 weeks. Home physical therapy will call to arrange visits.`,
    cachedResult: {
      summary: 'You are recovering from a right knee replacement. Use your walker and do your home exercises twice each day. Keep your incision clean and dry, and do not soak it in a bath or pool until your surgeon says it is okay. Your surgeon visit is in 2 weeks.',
      checklist: {
        medications: [
          { name: 'acetaminophen', plainPurpose: 'Helps with pain.', schedule: 'Take 2 tablets every 8 hours as needed. Do not take more than 6 tablets in 24 hours.', warnings: ['Do not exceed the daily limit in your instructions.'] },
          { name: 'aspirin', plainPurpose: 'Helps prevent blood clots after surgery.', schedule: 'Take 1 tablet twice daily for 4 weeks.', warnings: [] },
        ],
        followUps: [
          { what: 'Orthopedic surgeon visit', when: 'In 2 weeks', where: null, notes: null },
          { what: 'Home physical therapy', when: 'They will call to arrange visits', where: 'At home', notes: null },
        ],
        redFlags: [
          { symptom: 'Fever over 101°F, increasing incision redness, or drainage', action: 'Call your surgeon.' },
          { symptom: 'Sudden chest pain or trouble breathing', action: 'Call 911.' },
        ],
      },
      readingLevel: '6th grade',
      disclaimer: Disclaimer,
    },
    cachedQA: [
      { q: 'How often should I do my exercises?', a: 'Your discharge instructions say to do your home exercises twice each day.', citedText: 'Do your home exercises twice each day.' },
      { q: 'When do I see my surgeon?', a: 'Your orthopedic surgeon visit is in 2 weeks.', citedText: 'See your orthopedic surgeon in 2 weeks.' },
    ],
  },
]
