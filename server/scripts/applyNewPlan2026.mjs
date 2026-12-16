// Re-planned 2026/2027 first-semester timetable (spaced lecturer days, fewer courses per lecturer) for the Department of Physiotherapy (3rd, 4th and 5th DPT).
// Nothing is changed unless you add --apply.
//   node scripts/applyNewPlan2026.mjs            report only
//   node scripts/applyNewPlan2026.mjs --apply    make the change
// What it does:
//   1. removes DUFUHS-PST 539 and PST 623 from the timetable (the courses themselves are not deleted);
//   2. adds DUFUHS-PST 437 and 439 (taught by other departments);
//   3. moves every course to its final day and time (and locks it);
//   4. sets each course's lecturers as on your allocation sheets, and who teaches which week (104 weeks change);
//   5. sets each lecturer's main (clinical) day and second day.
// Before changing anything it checks: every week against what is in Varsitor now, that nobody is in two places at once,
// that nobody is in two courses of the same level at once, and that every session is on a day the lecturer teaches.
// If anything does not match, nothing is changed: send me the report.
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const TARGET = {"DUFUHS-PST 409": {"1": "Martins Nweke", "2": "Martins Nweke", "3": "Martins Nweke", "4": "Martins Nweke", "5": "Martins Nweke", "6": "Martins Nweke", "7": "Martins Nweke", "8": "Martins Nweke", "9": "Martins Nweke", "10": "Martins Nweke", "11": "Martins Nweke", "12": "Martins Nweke", "13": "Martins Nweke", "14": "Martins Nweke", "15": "Martins Nweke"}, "DUFUHS-PST 431": {"1": "OKEIBUNOR CHINYERE", "2": "OKEIBUNOR CHINYERE", "3": "OKEIBUNOR CHINYERE", "4": "OKEIBUNOR CHINYERE", "5": "OKEIBUNOR CHINYERE", "6": "OKEIBUNOR CHINYERE", "7": "OKEIBUNOR CHINYERE", "8": "OKEIBUNOR CHINYERE", "9": "OKEIBUNOR CHINYERE", "10": "OKEIBUNOR CHINYERE", "11": "OKEIBUNOR CHINYERE", "12": "OKEIBUNOR CHINYERE", "13": "OKEIBUNOR CHINYERE", "14": "OKEIBUNOR CHINYERE", "15": "OKEIBUNOR CHINYERE", "16": "OKEIBUNOR CHINYERE"}, "PST 415": {"1": "Chinyeaka Stephaline Ojukwu", "2": "Lucy Inyang Edet", "3": "Lucy Inyang Edet", "4": "Chinyeaka Stephaline Ojukwu", "5": "Chinyeaka Stephaline Ojukwu", "6": "Chinyeaka Stephaline Ojukwu", "7": "Chinyeaka Stephaline Ojukwu", "8": "Chinyeaka Stephaline Ojukwu", "9": "Chinyeaka Stephaline Ojukwu", "10": "Chinyeaka Stephaline Ojukwu", "11": "Chinyeaka Stephaline Ojukwu", "12": "Chinyeaka Stephaline Ojukwu", "13": "Chinyeaka Stephaline Ojukwu", "14": "Chinyeaka Stephaline Ojukwu", "15": "Chinyeaka Stephaline Ojukwu", "16": "Lucy Inyang Edet"}, "DUFUHS-PST 435": {"1": "Dr Jeneviv Nene John", "2": "Dr Jeneviv Nene John", "3": "Dr Jeneviv Nene John", "4": "Dr Jeneviv Nene John", "5": "Dr Jeneviv Nene John", "6": "Dr Jeneviv Nene John", "7": "Dr Jeneviv Nene John", "8": "Dr Jeneviv Nene John", "9": "Dr Jeneviv Nene John", "10": "Dr Jeneviv Nene John", "11": "Dr Jeneviv Nene John", "12": "Dr Jeneviv Nene John", "13": "Dr Jeneviv Nene John", "14": "Dr Jeneviv Nene John", "15": "Dr Jeneviv Nene John", "16": "Dr Jeneviv Nene John"}, "PST 413": {"1": "Dr Jeneviv Nene John", "2": "Dr Jeneviv Nene John", "3": "Dr Jeneviv Nene John", "4": "Dr Jeneviv Nene John", "5": "Dr Jeneviv Nene John", "6": "Dr Jeneviv Nene John", "7": "Dr Jeneviv Nene John", "8": "Dr Jeneviv Nene John", "9": "Dr Jeneviv Nene John", "10": "Dr Jeneviv Nene John", "11": "Dr Jeneviv Nene John", "12": "Dr Jeneviv Nene John", "13": "Dr Jeneviv Nene John", "14": "Dr Jeneviv Nene John", "15": "Dr Jeneviv Nene John", "16": "Dr Jeneviv Nene John"}, "DUFUHS-PST 631": {"1": "Frank Chukwu", "2": "Frank Chukwu", "3": "Frank Chukwu", "4": "Frank Chukwu", "5": "Frank Chukwu", "6": "Frank Chukwu", "7": "Frank Chukwu", "8": "Frank Chukwu", "9": "Frank Chukwu", "10": "Frank Chukwu", "11": "Frank Chukwu", "12": "Frank Chukwu", "13": "Frank Chukwu", "14": "Frank Chukwu"}, "DUFUHS-PST 429": {"1": "Prof Sam Chidi Ibeneme", "2": "Prof Sam Chidi Ibeneme", "3": "Prof Sam Chidi Ibeneme", "4": "Prof Sam Chidi Ibeneme", "5": "Prof Sam Chidi Ibeneme", "6": "Prof Sam Chidi Ibeneme", "7": "Prof Sam Chidi Ibeneme", "8": "Eleje Chiedozie Uchenna", "9": "Eleje Chiedozie Uchenna", "10": "Eleje Chiedozie Uchenna", "11": "Eleje Chiedozie Uchenna", "12": "Eleje Chiedozie Uchenna", "13": "Eleje Chiedozie Uchenna", "14": "Eleje Chiedozie Uchenna"}, "PST 613": {"1": "Dr Akachukwu Omumuagwula Nwosu", "2": "Dr Akachukwu Omumuagwula Nwosu", "3": "Dr Akachukwu Omumuagwula Nwosu", "4": "Dr Akachukwu Omumuagwula Nwosu", "5": "Dr Akachukwu Omumuagwula Nwosu", "6": "Dr Akachukwu Omumuagwula Nwosu", "7": "Dr Akachukwu Omumuagwula Nwosu", "8": "Dr Akachukwu Omumuagwula Nwosu", "9": "Dr Akachukwu Omumuagwula Nwosu", "10": "Dr Akachukwu Omumuagwula Nwosu", "11": "Dr Akachukwu Omumuagwula Nwosu", "12": "Dr Akachukwu Omumuagwula Nwosu", "13": "Dr Akachukwu Omumuagwula Nwosu", "14": "Dr Akachukwu Omumuagwula Nwosu", "15": "Dr Akachukwu Omumuagwula Nwosu"}, "PST 515": {"1": "Lucy Inyang Edet", "2": "Lucy Inyang Edet", "3": "Lucy Inyang Edet", "4": "Lucy Inyang Edet", "5": "Lucy Inyang Edet", "6": "Lucy Inyang Edet", "7": "Lucy Inyang Edet", "8": "Lucy Inyang Edet", "9": "Lucy Inyang Edet", "10": "Lucy Inyang Edet", "11": "Lucy Inyang Edet", "12": "Lucy Inyang Edet", "13": "Lucy Inyang Edet", "14": "Lucy Inyang Edet"}, "DUFUHS-PST 531": {"1": "Eleje Chiedozie Uchenna", "2": "Eleje Chiedozie Uchenna", "3": "Ngwoke Ibuchukwum Bernice", "4": "Ngwoke Ibuchukwum Bernice", "5": "Eleje Chiedozie Uchenna", "6": "Ngwoke Ibuchukwum Bernice", "7": "Eleje Chiedozie Uchenna", "8": "Ngwoke Ibuchukwum Bernice", "9": "Eleje Chiedozie Uchenna", "10": "Eleje Chiedozie Uchenna", "11": "Eleje Chiedozie Uchenna", "12": "Eleje Chiedozie Uchenna", "13": "Eleje Chiedozie Uchenna", "14": "Eleje Chiedozie Uchenna"}, "DUFUHS-PST 629": {"1": "Chinyeaka Stephaline Ojukwu", "2": "Chinyeaka Stephaline Ojukwu", "3": "Chinyeaka Stephaline Ojukwu", "4": "Chinyeaka Stephaline Ojukwu", "5": "Chinyeaka Stephaline Ojukwu", "6": "Chinyeaka Stephaline Ojukwu", "7": "Chinyeaka Stephaline Ojukwu", "8": "Chinyeaka Stephaline Ojukwu", "9": "Chinyeaka Stephaline Ojukwu", "10": "Chinyeaka Stephaline Ojukwu", "11": "Chinyeaka Stephaline Ojukwu", "12": "Chinyeaka Stephaline Ojukwu", "13": "Chinyeaka Stephaline Ojukwu", "14": "Chinyeaka Stephaline Ojukwu", "15": "Chinyeaka Stephaline Ojukwu"}, "PST 511": {"1": "Chioma Faustina Ngwu", "2": "Chioma Faustina Ngwu", "3": "Chioma Faustina Ngwu", "4": "Chioma Faustina Ngwu", "5": "Chioma Faustina Ngwu", "6": "Chioma Faustina Ngwu", "7": "Chioma Faustina Ngwu", "8": "Chioma Faustina Ngwu", "9": "Chioma Faustina Ngwu", "10": "Chioma Faustina Ngwu", "11": "Chioma Faustina Ngwu", "12": "Chioma Faustina Ngwu", "13": "Chioma Faustina Ngwu", "14": "Chioma Faustina Ngwu"}, "PST 421": {"1": "OKEIBUNOR CHINYERE", "2": "Chioma Faustina Ngwu", "3": "OKEIBUNOR CHINYERE", "4": "OKEIBUNOR CHINYERE", "5": "OKEIBUNOR CHINYERE", "6": "OKEIBUNOR CHINYERE", "7": "Chioma Faustina Ngwu", "8": "OKEIBUNOR CHINYERE", "9": "Chioma Faustina Ngwu", "10": "OKEIBUNOR CHINYERE", "11": "OKEIBUNOR CHINYERE", "12": "OKEIBUNOR CHINYERE", "13": "OKEIBUNOR CHINYERE", "14": "OKEIBUNOR CHINYERE", "15": "Chioma Faustina Ngwu", "16": "OKEIBUNOR CHINYERE"}, "DUFUHS-PST 529": {"1": "Lucy Inyang Edet", "2": "Lucy Inyang Edet", "3": "Lucy Inyang Edet", "4": "Lucy Inyang Edet", "5": "Lucy Inyang Edet", "6": "Lucy Inyang Edet", "7": "Lucy Inyang Edet", "8": "Lucy Inyang Edet", "9": "Lucy Inyang Edet", "10": "Lucy Inyang Edet", "11": "Lucy Inyang Edet", "12": "Lucy Inyang Edet", "13": "Lucy Inyang Edet", "14": "Lucy Inyang Edet"}, "DUFUHS-PST 527": {"1": "Frank Chukwu", "2": "Frank Chukwu", "3": "Frank Chukwu", "4": "Frank Chukwu", "5": "Frank Chukwu", "6": "Frank Chukwu", "7": "Frank Chukwu", "8": "Frank Chukwu", "9": "Frank Chukwu", "10": "Frank Chukwu", "11": "Frank Chukwu", "12": "Frank Chukwu", "13": "Frank Chukwu", "14": "Frank Chukwu"}, "DUFUHS-PST 537": {"1": "Amaka Enebe", "2": "Amaka Enebe", "3": "Amaka Enebe", "4": "Amaka Enebe", "5": "Amaka Enebe", "6": "Amaka Enebe", "7": "Amaka Enebe", "8": "Amaka Enebe", "9": "Amaka Enebe", "10": "Amaka Enebe", "11": "Amaka Enebe", "12": "Amaka Enebe", "13": "Amaka Enebe", "14": "Amaka Enebe"}, "PST 525": {"1": "Martins Nweke", "2": "Martins Nweke", "3": "Martins Nweke", "4": "Martins Nweke", "5": "Martins Nweke", "6": "Martins Nweke", "7": "Martins Nweke", "8": "Martins Nweke", "9": "Martins Nweke", "10": "Martins Nweke", "11": "Martins Nweke", "12": "Martins Nweke", "13": "Martins Nweke", "14": "Martins Nweke", "15": "Martins Nweke"}, "PST 513": {"1": "Martins Nweke", "2": "Martins Nweke", "3": "Dr Jeneviv Nene John", "4": "Martins Nweke", "5": "Dr Jeneviv Nene John", "6": "Martins Nweke", "7": "Dr Jeneviv Nene John", "8": "Dr Jeneviv Nene John", "9": "Dr Jeneviv Nene John", "10": "Dr Jeneviv Nene John", "11": "Dr Jeneviv Nene John", "12": "Martins Nweke", "13": "Martins Nweke", "14": "Dr Jeneviv Nene John"}, "PST 423": {"1": "Dr Juliet Lucy Ekowa", "2": "Dr Juliet Lucy Ekowa", "3": "Dr Juliet Lucy Ekowa", "4": "Dr Juliet Lucy Ekowa", "5": "Dr Juliet Lucy Ekowa", "6": "Dr Juliet Lucy Ekowa", "7": "Dr Juliet Lucy Ekowa", "8": "Dr Juliet Lucy Ekowa", "9": "Dr Juliet Lucy Ekowa", "10": "Dr Juliet Lucy Ekowa", "11": "Dr Juliet Lucy Ekowa", "12": "Dr Juliet Lucy Ekowa", "13": "Dr Juliet Lucy Ekowa"}, "DUFUHS-PST 433": {"1": "Chioma Faustina Ngwu", "2": "Chioma Faustina Ngwu", "3": "Chioma Faustina Ngwu", "4": "Chioma Faustina Ngwu", "5": "Chioma Faustina Ngwu", "6": "Chioma Faustina Ngwu", "7": "Frank Chukwu", "8": "Chioma Faustina Ngwu", "9": "Chioma Faustina Ngwu", "10": "Chioma Faustina Ngwu", "11": "Frank Chukwu", "12": "Chioma Faustina Ngwu", "13": "Chioma Faustina Ngwu", "14": "Chioma Faustina Ngwu", "15": "Chioma Faustina Ngwu"}, "PST 311": {"1": "Dr Juliet Lucy Ekowa", "2": "Dr Juliet Lucy Ekowa", "3": "Dr Juliet Lucy Ekowa", "4": "Dr Juliet Lucy Ekowa", "5": "Dr Juliet Lucy Ekowa", "6": "Dr Juliet Lucy Ekowa", "7": "Dr Juliet Lucy Ekowa", "8": "Dr Juliet Lucy Ekowa", "9": "Dr Juliet Lucy Ekowa", "10": "Dr Juliet Lucy Ekowa", "11": "Dr Juliet Lucy Ekowa", "12": "Dr Juliet Lucy Ekowa", "13": "Dr Juliet Lucy Ekowa", "14": "Dr Juliet Lucy Ekowa"}, "PST 411": {"1": "Ngwoke Ibuchukwum Bernice", "2": "Chinyeaka Stephaline Ojukwu", "3": "Chinyeaka Stephaline Ojukwu", "4": "Ngwoke Ibuchukwum Bernice", "5": "Chinyeaka Stephaline Ojukwu", "6": "Chinyeaka Stephaline Ojukwu", "7": "Ngwoke Ibuchukwum Bernice", "8": "Chinyeaka Stephaline Ojukwu", "9": "Chinyeaka Stephaline Ojukwu", "10": "Chinyeaka Stephaline Ojukwu", "11": "Ngwoke Ibuchukwum Bernice", "12": "Ngwoke Ibuchukwum Bernice", "13": "Ngwoke Ibuchukwum Bernice", "14": "Chinyeaka Stephaline Ojukwu", "15": "Chinyeaka Stephaline Ojukwu", "16": "Chinyeaka Stephaline Ojukwu"}, "PST 521": {"1": "Dr Akachukwu Omumuagwula Nwosu", "2": "Dr Akachukwu Omumuagwula Nwosu", "3": "Dr Akachukwu Omumuagwula Nwosu", "4": "Dr Akachukwu Omumuagwula Nwosu", "5": "Dr Akachukwu Omumuagwula Nwosu", "6": "Dr Akachukwu Omumuagwula Nwosu", "7": "Dr Akachukwu Omumuagwula Nwosu", "8": "Dr Akachukwu Omumuagwula Nwosu", "9": "Dr Akachukwu Omumuagwula Nwosu", "10": "Dr Akachukwu Omumuagwula Nwosu", "11": "Dr Akachukwu Omumuagwula Nwosu", "12": "Dr Akachukwu Omumuagwula Nwosu", "13": "Dr Akachukwu Omumuagwula Nwosu", "14": "Dr Akachukwu Omumuagwula Nwosu"}, "DUFUHS-PST 427": {"1": "Amaka Enebe", "2": "Eleje Chiedozie Uchenna", "3": "Amaka Enebe", "4": "Amaka Enebe", "5": "Eleje Chiedozie Uchenna", "6": "Eleje Chiedozie Uchenna", "7": "Eleje Chiedozie Uchenna", "8": "Amaka Enebe", "9": "Amaka Enebe", "10": "Eleje Chiedozie Uchenna", "11": "Amaka Enebe", "12": "Amaka Enebe", "13": "Eleje Chiedozie Uchenna", "14": "Eleje Chiedozie Uchenna", "15": "Amaka Enebe"}, "DUFUHS-PST 533": {"1": "Ngwoke Ibuchukwum Bernice", "2": "Ngwoke Ibuchukwum Bernice", "3": "Ngwoke Ibuchukwum Bernice", "4": "Ngwoke Ibuchukwum Bernice", "5": "Ngwoke Ibuchukwum Bernice", "6": "Ngwoke Ibuchukwum Bernice", "7": "Ngwoke Ibuchukwum Bernice", "8": "Ngwoke Ibuchukwum Bernice", "9": "Ngwoke Ibuchukwum Bernice", "10": "Ngwoke Ibuchukwum Bernice", "11": "Ngwoke Ibuchukwum Bernice", "12": "Ngwoke Ibuchukwum Bernice", "13": "Ngwoke Ibuchukwum Bernice", "14": "Ngwoke Ibuchukwum Bernice"}, "DUFUHS-PST 627": {"1": "Martins Nweke", "2": "Martins Nweke", "3": "Martins Nweke", "4": "Martins Nweke", "5": "Martins Nweke", "6": "Martins Nweke", "7": "Martins Nweke", "8": "Martins Nweke", "9": "Martins Nweke", "10": "Martins Nweke", "11": "Martins Nweke", "12": "Martins Nweke", "13": "Martins Nweke", "14": "Martins Nweke"}, "PST 303": {"1": "Helen Chinazor Nwofia", "2": "Helen Chinazor Nwofia", "3": "Helen Chinazor Nwofia", "4": "Helen Chinazor Nwofia", "5": "Helen Chinazor Nwofia", "6": "Helen Chinazor Nwofia", "7": "Helen Chinazor Nwofia", "8": "Helen Chinazor Nwofia", "9": "Helen Chinazor Nwofia", "10": "Helen Chinazor Nwofia", "11": "Helen Chinazor Nwofia", "12": "Helen Chinazor Nwofia", "13": "Helen Chinazor Nwofia", "14": "Helen Chinazor Nwofia", "15": "Helen Chinazor Nwofia", "16": "Helen Chinazor Nwofia"}, "PST 621": {"1": "Eleje Chiedozie Uchenna", "2": "Eleje Chiedozie Uchenna", "3": "Eleje Chiedozie Uchenna", "4": "Eleje Chiedozie Uchenna", "5": "Eleje Chiedozie Uchenna", "6": "Eleje Chiedozie Uchenna", "7": "Eleje Chiedozie Uchenna", "8": "Eleje Chiedozie Uchenna", "9": "Eleje Chiedozie Uchenna", "10": "Eleje Chiedozie Uchenna", "11": "Eleje Chiedozie Uchenna", "12": "Eleje Chiedozie Uchenna", "13": "Eleje Chiedozie Uchenna", "14": "Eleje Chiedozie Uchenna"}, "PST 313": {"1": "Amaka Enebe", "2": "Amaka Enebe", "3": "Lucy Inyang Edet", "4": "Lucy Inyang Edet", "5": "Amaka Enebe", "6": "Amaka Enebe", "7": "Amaka Enebe", "8": "Amaka Enebe", "9": "Amaka Enebe", "10": "Amaka Enebe", "11": "Lucy Inyang Edet", "12": "Amaka Enebe", "13": "Amaka Enebe"}, "PST 523": {"1": "Dr Juliet Lucy Ekowa", "2": "Dr Juliet Lucy Ekowa", "3": "Dr Juliet Lucy Ekowa", "4": "Dr Juliet Lucy Ekowa", "5": "Dr Juliet Lucy Ekowa", "6": "Dr Juliet Lucy Ekowa", "7": "Dr Juliet Lucy Ekowa", "8": "Dr Juliet Lucy Ekowa", "9": "Dr Juliet Lucy Ekowa", "10": "Dr Juliet Lucy Ekowa", "11": "Dr Juliet Lucy Ekowa", "12": "Dr Juliet Lucy Ekowa", "13": "Dr Juliet Lucy Ekowa", "14": "Dr Juliet Lucy Ekowa"}, "PST 611": {"1": "Helen Chinazor Nwofia", "2": "Helen Chinazor Nwofia", "3": "Helen Chinazor Nwofia", "4": "Helen Chinazor Nwofia", "5": "Helen Chinazor Nwofia", "6": "Helen Chinazor Nwofia", "7": "Helen Chinazor Nwofia", "8": "Helen Chinazor Nwofia", "9": "Helen Chinazor Nwofia", "10": "Helen Chinazor Nwofia", "11": "Helen Chinazor Nwofia", "12": "Helen Chinazor Nwofia", "13": "Helen Chinazor Nwofia", "14": "Helen Chinazor Nwofia", "15": "Helen Chinazor Nwofia"}, "PST 625": {"1": "Dr Akachukwu Omumuagwula Nwosu", "2": "Dr Akachukwu Omumuagwula Nwosu", "3": "Dr Akachukwu Omumuagwula Nwosu", "4": "Dr Akachukwu Omumuagwula Nwosu", "5": "Dr Akachukwu Omumuagwula Nwosu", "6": "Dr Juliet Lucy Ekowa", "7": "Dr Akachukwu Omumuagwula Nwosu", "8": "Dr Akachukwu Omumuagwula Nwosu", "9": "Dr Akachukwu Omumuagwula Nwosu", "10": "Dr Juliet Lucy Ekowa", "11": "Dr Juliet Lucy Ekowa", "12": "Dr Akachukwu Omumuagwula Nwosu", "13": "Dr Akachukwu Omumuagwula Nwosu", "14": "Dr Juliet Lucy Ekowa", "15": "Dr Akachukwu Omumuagwula Nwosu"}, "PST 425": {"1": "OKEIBUNOR CHINYERE", "2": "Ngwoke Ibuchukwum Bernice", "3": "Ngwoke Ibuchukwum Bernice", "4": "OKEIBUNOR CHINYERE", "5": "OKEIBUNOR CHINYERE", "6": "OKEIBUNOR CHINYERE", "7": "OKEIBUNOR CHINYERE", "8": "Ngwoke Ibuchukwum Bernice", "9": "Ngwoke Ibuchukwum Bernice", "10": "Ngwoke Ibuchukwum Bernice", "11": "Ngwoke Ibuchukwum Bernice", "12": "Ngwoke Ibuchukwum Bernice", "13": "OKEIBUNOR CHINYERE", "14": "OKEIBUNOR CHINYERE"}};
const PLAN = {"main": {"Martins Nweke": 1, "OKEIBUNOR CHINYERE": 2, "Chinyeaka Stephaline Ojukwu": 3, "Lucy Inyang Edet": 5, "Dr Jeneviv Nene John": 5, "Frank Chukwu": 4, "Prof Sam Chidi Ibeneme": 3, "Eleje Chiedozie Uchenna": 2, "Dr Akachukwu Omumuagwula Nwosu": 4, "Ngwoke Ibuchukwum Bernice": 2, "Chioma Faustina Ngwu": 4, "Amaka Enebe": 3, "Dr Juliet Lucy Ekowa": 4, "Helen Chinazor Nwofia": 3}, "second": {"Martins Nweke": 5, "Chinyeaka Stephaline Ojukwu": 4, "Lucy Inyang Edet": 3, "Frank Chukwu": 3, "Eleje Chiedozie Uchenna": 3, "Ngwoke Ibuchukwum Bernice": 4, "Chioma Faustina Ngwu": 2, "Amaka Enebe": 5, "Dr Juliet Lucy Ekowa": 2, "Helen Chinazor Nwofia": 5, "OKEIBUNOR CHINYERE": 1}, "third": {}, "slots": {"PST 303": [{"day": 3, "start": 660, "len": 120}], "PST 311": [{"day": 2, "start": 540, "len": 120}], "PST 313": [{"day": 5, "start": 960, "len": 120}], "DUFUHS-PST 409": [{"day": 1, "start": 960, "len": 120}], "DUFUHS-PST 427": [{"day": 3, "start": 840, "len": 120}], "DUFUHS-PST 429": [{"day": 3, "start": 540, "len": 120}], "DUFUHS-PST 431": [{"day": 2, "start": 540, "len": 120}], "DUFUHS-PST 433": [{"day": 4, "start": 660, "len": 60}], "DUFUHS-PST 435": [{"day": 5, "start": 540, "len": 120}], "PST 411": [{"day": 4, "start": 960, "len": 120}], "PST 413": [{"day": 5, "start": 960, "len": 120}], "PST 415": [{"day": 3, "start": 660, "len": 120}], "PST 421": [{"day": 2, "start": 840, "len": 120}], "PST 423": [{"day": 4, "start": 720, "len": 60}], "PST 425": [{"day": 2, "start": 660, "len": 120}], "DUFUHS-PST 527": [{"day": 3, "start": 660, "len": 120}], "DUFUHS-PST 529": [{"day": 5, "start": 840, "len": 120}], "DUFUHS-PST 531": [{"day": 2, "start": 840, "len": 120}], "DUFUHS-PST 533": [{"day": 2, "start": 540, "len": 120}], "DUFUHS-PST 537": [{"day": 3, "start": 540, "len": 120}], "PST 511": [{"day": 4, "start": 540, "len": 120}, {"day": 2, "start": 660, "len": 60}], "PST 513": [{"day": 5, "start": 660, "len": 120}], "PST 515": [{"day": 3, "start": 960, "len": 120}], "PST 521": [{"day": 4, "start": 660, "len": 120}], "PST 523": [{"day": 4, "start": 840, "len": 60}], "PST 525": [{"day": 1, "start": 660, "len": 120}], "DUFUHS-PST 627": [{"day": 5, "start": 540, "len": 120}], "DUFUHS-PST 629": [{"day": 3, "start": 960, "len": 120}], "DUFUHS-PST 631": [{"day": 4, "start": 840, "len": 120}], "PST 601": [{"day": 1, "start": 540, "len": 180}], "PST 611": [{"day": 5, "start": 840, "len": 120}], "PST 613": [{"day": 4, "start": 960, "len": 120}], "PST 621": [{"day": 2, "start": 660, "len": 120}], "PST 625": [{"day": 4, "start": 540, "len": 120}], "DUFUHS-PST 437": [{"day": 1, "start": 660, "len": 60}], "DUFUHS-PST 439": [{"day": 1, "start": 540, "len": 120}]}, "weeks": [], "lecturers": {"DUFUHS-PST 409": ["Martins Nweke"], "DUFUHS-PST 431": ["OKEIBUNOR CHINYERE"], "PST 415": ["Chinyeaka Stephaline Ojukwu", "Lucy Inyang Edet"], "DUFUHS-PST 435": ["Dr Jeneviv Nene John"], "PST 413": ["Dr Jeneviv Nene John"], "DUFUHS-PST 631": ["Frank Chukwu"], "DUFUHS-PST 429": ["Eleje Chiedozie Uchenna", "Prof Sam Chidi Ibeneme"], "PST 613": ["Dr Akachukwu Omumuagwula Nwosu"], "PST 515": ["Lucy Inyang Edet"], "DUFUHS-PST 531": ["Eleje Chiedozie Uchenna", "Ngwoke Ibuchukwum Bernice"], "DUFUHS-PST 629": ["Chinyeaka Stephaline Ojukwu"], "PST 511": ["Chioma Faustina Ngwu"], "PST 421": ["Chioma Faustina Ngwu", "OKEIBUNOR CHINYERE"], "DUFUHS-PST 529": ["Lucy Inyang Edet"], "DUFUHS-PST 527": ["Frank Chukwu"], "DUFUHS-PST 537": ["Amaka Enebe"], "PST 525": ["Martins Nweke"], "PST 513": ["Dr Jeneviv Nene John", "Martins Nweke"], "PST 423": ["Dr Juliet Lucy Ekowa"], "DUFUHS-PST 433": ["Chioma Faustina Ngwu", "Frank Chukwu"], "PST 311": ["Dr Juliet Lucy Ekowa"], "PST 411": ["Chinyeaka Stephaline Ojukwu", "Ngwoke Ibuchukwum Bernice"], "PST 521": ["Dr Akachukwu Omumuagwula Nwosu"], "DUFUHS-PST 427": ["Amaka Enebe", "Eleje Chiedozie Uchenna"], "DUFUHS-PST 533": ["Ngwoke Ibuchukwum Bernice"], "DUFUHS-PST 627": ["Martins Nweke"], "PST 303": ["Helen Chinazor Nwofia"], "PST 621": ["Eleje Chiedozie Uchenna"], "PST 313": ["Amaka Enebe", "Lucy Inyang Edet"], "PST 523": ["Dr Juliet Lucy Ekowa"], "PST 611": ["Helen Chinazor Nwofia"], "PST 625": ["Dr Akachukwu Omumuagwula Nwosu", "Dr Juliet Lucy Ekowa"], "PST 425": ["Ngwoke Ibuchukwum Bernice", "OKEIBUNOR CHINYERE"]}, "remove": ["DUFUHS-PST 539", "PST 623"], "add": {"DUFUHS-PST 437": {"title": "Systemic Pathology for Physiotherapists", "level": 400, "hoursPerWeek": 1}, "DUFUHS-PST 439": {"title": "Pharmacology for Physiotherapists II", "level": 400, "hoursPerWeek": 2}}};
const NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const lap = (a, b) => a.day === b.day && a.start < b.start + b.len && b.start < a.start + a.len;
const problems = [];
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const staff = new Map((await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1", [I])).rows.map((r) => [r.id, r.full_name]));
  const idByName = new Map([...staff].map(([id, n]) => [n, id]));
  const courseRows = (await pool.query("SELECT id, code FROM courses WHERE institution_id = $1", [I])).rows;
  const codeOf = new Map(courseRows.map((r) => [r.id, r.code]));
  const idOfCode = new Map(courseRows.map((r) => [r.code, r.id]));
  const tts = (await pool.query("SELECT id, title, settings, items FROM tt_timetables WHERE institution_id = $1", [I])).rows.filter((t) => Array.isArray(t.items) && t.items.length);
  if (tts.length !== 1) problems.push(`expected one timetable, found ${tts.length}`);
  for (const t of tts) {
    try {
      const f = (await pool.query("SELECT finalised_at FROM tt_timetables WHERE id = $1", [t.id])).rows[0];
      if (f && f.finalised_at) problems.push("the timetable is marked Final (locked): unlock it in Varsitor first, then run this again");
    } catch { /* the Final/lock feature is not installed yet */ }
  }
  const T = tts[0];
  const items = (T ? T.items : []).map((it) => ({ it, code: it.code || codeOf.get(it.courseId) }));
  const byCode = new Map(items.map((x) => [x.code, x]));
  const cids = [...new Set(items.map((x) => x.it.courseId).filter(Boolean))];
  const outs = new Map((await pool.query("SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)", [cids])).rows.map((r) => [r.course_id, Array.isArray(r.weeks) ? r.weeks : []]));
  const need = new Set([...Object.keys(PLAN.main), ...PLAN.weeks.flatMap((c) => [c.from, c.to]), ...Object.values(PLAN.lecturers).flat()]);
  for (const n of need) if (!idByName.has(n)) problems.push(`no lecturer named "${n}" in Varsitor`);
  // ---- 1. remove / add courses
  console.log("1. Courses taken off the timetable");
  const removeSet = new Set();
  for (const code of PLAN.remove) { if (byCode.has(code)) { removeSet.add(code); console.log(`   ${code}: removed`); } else console.log(`   ${code}: not on the timetable (nothing to remove)`); }
  console.log("\n2. Courses taught by other departments, added");
  const added = [];
  for (const [code, a] of Object.entries(PLAN.add)) {
    if (byCode.has(code)) { console.log(`   ${code}: already on the timetable`); continue; }
    const cid = idOfCode.get(code);
    if (!cid) { problems.push(`${code} is not a course in Varsitor`); continue; }
    const it = { key: "c" + cid.replace(/-/g, "").slice(0, 8), code, courseId: cid, title: a.title, level: a.level, hoursPerWeek: a.hoursPerWeek, external: true, practical: false, venue: "", lecturers: [], slots: [] };
    added.push(it); items.push({ it, code }); byCode.set(code, { it, code });
    console.log(`   ${code}: ${a.title} (${a.hoursPerWeek} h/week)`);
  }
  // ---- 3. new slots
  console.log("\n3. Final day and time of every course");
  const live = () => items.filter((x) => !removeSet.has(x.code));
  const slotsOf = new Map(items.map((x) => [x.code, x.it.slots || []]));
  for (const [code, list] of Object.entries(PLAN.slots)) {
    const x = byCode.get(code);
    if (!x) { problems.push(`${code} is not on the timetable`); continue; }
    const ns = list.map((s, i) => ({ venue: ((x.it.slots || [])[i] || {}).venue || "", ...s, locked: true }));
    x.newSlots = ns; slotsOf.set(code, ns);
    const was = (x.it.slots || []).map((s) => `${NAMES[s.day].slice(0, 3)} ${hh(s.start)}`).join(", ") || "-";
    console.log(`   ${code.padEnd(15)} ${was.padEnd(22)} -> ${ns.map((s) => `${NAMES[s.day].slice(0, 3)} ${hh(s.start)}-${hh(s.start + s.len)}`).join(", ")}`);
  }
  for (const x of live()) if (!PLAN.slots[x.code] && !(x.it.slots || []).length) problems.push(`${x.code} has no session placed`);
  // same level at once
  const L = live();
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    if (!L[i].it.level || L[i].it.level !== L[j].it.level) continue;
    for (const a of slotsOf.get(L[i].code) || []) for (const b of slotsOf.get(L[j].code) || []) if (lap(a, b)) problems.push(`${L[i].code} and ${L[j].code} (level ${L[i].it.level}) overlap on ${NAMES[a.day]} ${hh(a.start)}`);
  }
  // ---- 4. weeks
  console.log("\n4. Teaching weeks");
  const next = new Map([...outs].map(([k, w]) => [k, w.map((y) => ({ ...y }))]));
  const touched = new Set();
  // Every taught week is set to the final plan (what the outlines in Varsitor have today does not matter)
  let diff = 0;
  for (const [code, wk] of Object.entries(TARGET)) {
    const x = byCode.get(code);
    if (!x) { problems.push(`${code} is not on the timetable`); continue; }
    for (const y of next.get(x.it.courseId) || []) {
      const name = wk[String(y.week)]; if (!name) continue;
      const id = idByName.get(name);
      if (!id) { problems.push(`${name} is not found in Varsitor`); continue; }
      if (y.lecturerId !== id) { y.lecturerId = id; diff++; touched.add(code); }
    }
  }
  console.log(`   ${diff} weeks change lecturer, in ${touched.size} courses`);
  const allowed = (n) => new Set([PLAN.main[n], PLAN.second[n], PLAN.third[n]].filter(Boolean));
  const days = (code) => (slotsOf.get(code) || []).map((s) => s.day);
  // lecturers of each course must be exactly the plan
  for (const [code, names] of Object.entries(PLAN.lecturers)) {
    const x = byCode.get(code); if (!x) continue;
    const got = [...new Set((next.get(x.it.courseId) || []).map((y) => y.lecturerId).filter(Boolean))].map((id) => staff.get(id)).sort();
    if (JSON.stringify(got) !== JSON.stringify([...names].sort())) problems.push(`${code}: lecturers after the change would be ${got.join(", ")}, the plan has ${names.join(", ")}`);
  }
  // everyone on their own days; nobody in two places at once
  const whoAt = new Map();
  const add = (week, id, code) => { const k = `${week}|${id}`; (whoAt.get(k) || whoAt.set(k, []).get(k)).push({ code, s: slotsOf.get(code) || [] }); };
  for (const x of live()) for (const y of (next.get(x.it.courseId) || []).filter((z) => z.lecturerId)) {
    add(y.week, y.lecturerId, x.code);
    const n = staff.get(y.lecturerId);
    if (allowed(n).size && !days(x.code).some((d) => allowed(n).has(d))) problems.push(`${x.code} week ${y.week}: ${n} would teach on ${days(x.code).map((d) => NAMES[d]).join("/")}, which is not one of their days`);
  }
  for (const [k, arr] of whoAt) for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) if (arr[i].code !== arr[j].code && arr[i].s.some((a) => arr[j].s.some((b) => lap(a, b)))) problems.push(`week ${k.split("|")[0]}: ${staff.get(k.split("|")[1])} would be in ${arr[i].code} and ${arr[j].code} at the same time`);
  // hours per lecturer
  const hrs = new Map();
  for (const x of live()) { const h = (slotsOf.get(x.code) || []).reduce((a, s) => a + s.len, 0) / 60; for (const y of (next.get(x.it.courseId) || []).filter((z) => z.lecturerId)) hrs.set(y.lecturerId, (hrs.get(y.lecturerId) || 0) + h); }
  console.log("\n   teaching hours per lecturer (lectures, whole semester):");
  for (const [id, h] of [...hrs].sort((a, b) => b[1] - a[1])) console.log(`   ${String(staff.get(id)).padEnd(34)} ${h}`);
  // ---- 5. days
  console.log("\n5. Main (clinical) and second day");
  for (const n of Object.keys(PLAN.main)) console.log(`   ${n.padEnd(34)} ${NAMES[PLAN.main[n]]}${PLAN.second[n] ? " / " + NAMES[PLAN.second[n]] : ""}${PLAN.third[n] ? "   (third day " + NAMES[PLAN.third[n]] + ", online lecturer)" : ""}`);
  if (problems.length) {
    console.log("\nNOTHING WILL BE CHANGED. These did not match the plan:");
    for (const p of problems.slice(0, 80)) console.log("  - " + p);
    if (problems.length > 80) console.log(`  ... and ${problems.length - 80} more`);
    console.log("Send me this report and I will adjust the plan to what is in Varsitor now.");
  } else if (!APPLY) {
    console.log("\nEverything matches. Run again with --apply to make the changes.");
    console.log("Afterwards: upload the Word outlines (step 3), then in Varsitor press Update the department (do NOT press Place automatically).");
  } else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const settings = { ...(T.settings || {}), preferredDays: { ...((T.settings || {}).preferredDays || {}) }, secondDays: {} };
      for (const n of Object.keys(PLAN.main)) { settings.preferredDays[idByName.get(n)] = PLAN.main[n]; if (PLAN.second[n]) settings.secondDays[idByName.get(n)] = PLAN.second[n]; }
      const newItems = [];
      for (const it of T.items) {
        const code = it.code || codeOf.get(it.courseId);
        if (removeSet.has(code)) continue;
        const x = byCode.get(code);
        let o = { ...it };
        if (x && x.newSlots) o.slots = x.newSlots;
        if (PLAN.lecturers[code]) o.lecturers = PLAN.lecturers[code];
        if (code === "PST 601") o.lecturers = ["Martins Nweke", "Prof Sam Chidi Ibeneme"]; // shown on Monday for students to see; no lectures here
        newItems.push(o);
      }
      for (const it of added) newItems.push({ ...it, slots: (byCode.get(it.code).newSlots || []) });
      await c.query("UPDATE tt_timetables SET settings = $2, items = $3, updated_at = now() WHERE id = $1", [T.id, JSON.stringify(settings), JSON.stringify(newItems)]);
      for (const code of touched) {
        const cid = byCode.get(code).it.courseId;
        await c.query("UPDATE tt_outlines SET weeks = $2, updated_at = now() WHERE course_id = $1", [cid, JSON.stringify(next.get(cid))]);
      }
      await c.query("COMMIT");
      console.log("\nDone. Hard-refresh Varsitor (Ctrl+Shift+R). Next: upload the Word outlines, then Update the department. Do not press Place automatically.");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
