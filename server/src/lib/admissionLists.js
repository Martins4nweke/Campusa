// Fixed lists for the application form and admission setup (2026-09-29).
// Served to the client by the API, so the dropdowns and the server-side
// validation always use the same list.

export const WAEC_SUBJECTS = [
  "English Language",
  "Mathematics",
  "Further Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Agricultural Science",
  "Animal Husbandry",
  "Fisheries",
  "Economics",
  "Geography",
  "Government",
  "History",
  "Civic Education",
  "Literature in English",
  "Christian Religious Studies",
  "Islamic Studies",
  "Commerce",
  "Financial Accounting",
  "Book Keeping",
  "Marketing",
  "Office Practice",
  "Insurance",
  "Computer Studies",
  "Data Processing",
  "Technical Drawing",
  "Basic Electricity",
  "Electronics",
  "Auto Mechanics",
  "Building Construction",
  "Metalwork",
  "Woodwork",
  "Food and Nutrition",
  "Home Management",
  "Clothing and Textiles",
  "Health Education",
  "Physical Education",
  "Visual Art",
  "Music",
  "French",
  "Arabic",
  "Yoruba",
  "Igbo",
  "Hausa",
];

export const JAMB_SUBJECTS = [
  "Use of English",
  "Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Agricultural Science",
  "Economics",
  "Geography",
  "Government",
  "History",
  "Literature in English",
  "Christian Religious Studies",
  "Islamic Studies",
  "Commerce",
  "Principles of Accounts",
  "Computer Studies",
  "Home Economics",
  "Physical and Health Education",
  "Art",
  "Music",
  "French",
  "Arabic",
  "Yoruba",
  "Igbo",
  "Hausa",
];

// JAMB's compulsory subject — every programme's 4 JAMB subjects must
// include it.
export const JAMB_ENGLISH = "Use of English";

// Best to worst. A "credit" is C6 or better.
export const WAEC_GRADES = ["A1", "B2", "B3", "C4", "C5", "C6", "D7", "E8", "F9"];

export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno",
  "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT (Abuja)", "Gombe",
  "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos",
  "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
  "Taraba", "Yobe", "Zamfara",
];

export const GENDERS = ["Male", "Female"];

export function admissionLists() {
  return {
    waecSubjects: WAEC_SUBJECTS,
    jambSubjects: JAMB_SUBJECTS,
    jambEnglish: JAMB_ENGLISH,
    waecGrades: WAEC_GRADES,
    nigerianStates: NIGERIAN_STATES,
    genders: GENDERS,
  };
}
