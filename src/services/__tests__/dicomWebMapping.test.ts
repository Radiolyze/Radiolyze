import { describe, it, expect } from "vitest";
import {
  compareStudyRecords,
  mapStudyRecordToPatient,
  mapStudyRecordToStudy,
  mapSeriesRecordToSeries,
  type DicomJsonRecord,
} from "../dicomWebMapping";

describe("mapStudyRecordToPatient", () => {
  it("extracts and normalizes patient fields from a DICOM JSON record", () => {
    const record: DicomJsonRecord = {
      "00100020": { Value: ["MRN-123"] },
      "00100010": { Value: [{ Alphabetic: "Doe^Jane" }] },
      "00100030": { Value: ["19800115"] },
      "00100040": { Value: ["F"] },
    };

    const patient = mapStudyRecordToPatient(record, "study-1");

    expect(patient).toEqual({
      id: "MRN-123",
      name: "Doe, Jane",
      dateOfBirth: "1980-01-15",
      gender: "F",
      mrn: "MRN-123",
    });
  });

  it("falls back to defaults when tags are missing", () => {
    const patient = mapStudyRecordToPatient({}, "study-42");

    expect(patient.id).toBe("patient-study-42");
    expect(patient.name).toBe("Unbekannt");
    expect(patient.dateOfBirth).toBe("");
    expect(patient.gender).toBe("O");
  });

  it('normalizes an unrecognized gender code to "O"', () => {
    const record: DicomJsonRecord = { "00100040": { Value: ["X"] } };
    expect(mapStudyRecordToPatient(record, "study-1").gender).toBe("O");
  });

  it("formats a person name without a first-name component using just the last name", () => {
    const record: DicomJsonRecord = { "00100010": { Value: ["Doe"] } };
    expect(mapStudyRecordToPatient(record, "study-1").name).toBe("Doe");
  });
});

describe("mapStudyRecordToStudy", () => {
  it("extracts and normalizes study fields, taking the first value of a multi-valued modality tag", () => {
    const record: DicomJsonRecord = {
      "00080050": { Value: ["ACC-999"] },
      "00080061": { Value: [["CT", "PT"]] },
      "00080020": { Value: ["20260115"] },
      "00081030": { Value: ["Chest CT"] },
      "00080090": { Value: [{ Alphabetic: "Smith^John" }] },
    };

    const study = mapStudyRecordToStudy(record, "patient-1", "study-1");

    expect(study).toEqual({
      id: "study-1",
      patientId: "patient-1",
      accessionNumber: "ACC-999",
      modality: "CT",
      studyDate: "2026-01-15",
      studyDescription: "Chest CT",
      referringPhysician: "Smith, John",
      series: [],
    });
  });

  it("invents neither a modality nor a date when the tags are missing", () => {
    const study = mapStudyRecordToStudy({}, "patient-1", "study-7");

    expect(study.accessionNumber).toBe("ACC-study-7");
    expect(study.modality).toBe("OT");
    expect(study.studyDescription).toBe("Unbekannte Studie");
    expect(study.referringPhysician).toBe("Unbekannt");
    expect(study.studyDate).toBe("");
  });

  it.each([
    [["MG"], "MG"],
    [["SR", "MR"], "MR"],
    [["SEG", "SR", "CT"], "CT"],
    [["SR"], "SR"],
  ])("names the images of %j, not the reports added later", (modalities, expected) => {
    const record: DicomJsonRecord = { "00080061": { Value: modalities } };
    expect(mapStudyRecordToStudy(record, "patient-1", "study-1").modality).toBe(expected);
  });
});

it("sorts studies newest first and those without a date last", () => {
  const taken = (date?: string, time?: string): DicomJsonRecord => ({
    "00080020": { Value: date ? [date] : [] },
    "00080030": { Value: time ? [time] : [] },
  });
  const [undated, old, morning, evening] = [
    taken(),
    taken("20251231", "235959"),
    taken("20260101", "080000"),
    taken("20260101", "200000"),
  ];
  expect([undated, morning, old, evening].sort(compareStudyRecords)).toEqual([
    evening,
    morning,
    old,
    undated,
  ]);
});
