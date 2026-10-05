// Peaceland University, Enugu - DEMO DATA catalogue (2026-10-05).
// Everything here is fictitious: names, emails, courses' lecturers.
// Used by seedPeaceland.js; remove it all again with clearPeaceland.js.
//
// Each programme lists 20 courses: 5 per semester x 2 semesters x 2 levels
// (100 and 200). `c` is "|"-separated: 100L first semester, 100L second,
// 200L first, 200L second (5 titles each, in that order).

export const INSTITUTION = {
  name: "Peaceland University, Enugu",
  shortName: "PLU",
  emailDomain: "peacelanduni.edu.ng",
};

// level: undergraduate | postgraduate. prefix: course-code prefix.
export const FACULTIES = [
  {
    code: "FSC", name: "Faculty of Science",
    departments: [
      { code: "CSC", name: "Department of Computer Science", programmes: [
        { name: "B.Sc. Computer Science", years: 4, prefix: "CSC", c: "Introduction to Computer Science|Programming Fundamentals I|Discrete Mathematics I|Calculus I|Digital Logic Design|Programming Fundamentals II|Computer Hardware and Organisation|Linear Algebra|Probability and Statistics I|Information Systems Basics|Data Structures and Algorithms|Object-Oriented Programming|Computer Architecture|Numerical Methods|Database Systems I|Operating Systems I|Systems Analysis and Design|Web Application Development|Theory of Computation|Database Systems II" },
      ] },
      { code: "MTH", name: "Department of Mathematics", programmes: [
        { name: "B.Sc. Mathematics", years: 4, prefix: "MTH", c: "Algebra and Trigonometry|Elementary Calculus|Vectors and Geometry|Introductory Mechanics|Mathematical Logic|Calculus II|Linear Algebra I|Elementary Probability|Number Theory|Introduction to Programming with Python|Real Analysis I|Abstract Algebra I|Ordinary Differential Equations I|Mathematical Methods I|Statistical Inference I|Real Analysis II|Linear Algebra II|Complex Analysis I|Numerical Analysis I|Mathematical Modelling" },
      ] },
      { code: "PHY", name: "Department of Physics", programmes: [
        { name: "B.Sc. Physics", years: 4, prefix: "PHY", c: "Mechanics and Properties of Matter|Heat and Thermodynamics I|Mathematics for Physics|Practical Physics I|Introduction to Electronics|Electricity and Magnetism I|Waves and Optics|Modern Physics I|Practical Physics II|Mathematical Methods I|Classical Mechanics I|Electromagnetism II|Thermal Physics|Quantum Physics I|Electronics Laboratory|Optics and Photonics|Atomic and Nuclear Physics|Solid State Physics I|Mathematical Methods II|Computational Physics" },
      ] },
      { code: "CHM", name: "Department of Chemistry", programmes: [
        { name: "B.Sc. Chemistry", years: 4, prefix: "CHM", c: "General Chemistry I|Introductory Physical Chemistry|Introductory Organic Chemistry|Chemistry Practical I|Mathematics for Chemists|General Chemistry II|Inorganic Chemistry I|Atomic Structure and Bonding|Chemistry Practical II|Introduction to Environmental Chemistry|Organic Chemistry I|Chemical Thermodynamics|Analytical Chemistry I|Coordination Chemistry|Chemistry Laboratory Techniques|Organic Chemistry II|Chemical Kinetics|Spectroscopic Methods|Industrial Chemistry|Instrumental Analysis" },
      ] },
      { code: "BCH", name: "Department of Biochemistry", programmes: [
        { name: "B.Sc. Biochemistry", years: 4, prefix: "BCH", c: "General Biology I|General Chemistry I|Introduction to Biochemistry|Elementary Mathematics|Biology Practical I|General Biology II|Organic Chemistry Basics|Cell Biology|Physics for Life Sciences|Biochemistry Practical I|Proteins and Enzymes|Carbohydrate Metabolism|Analytical Biochemistry|Genetics|Biostatistics|Lipid and Nucleic Acid Metabolism|Enzymology|Physiological Chemistry|Molecular Biology I|Biochemistry Laboratory Methods" },
      ] },
      { code: "MCB", name: "Department of Microbiology", programmes: [
        { name: "B.Sc. Microbiology", years: 4, prefix: "MCB", c: "General Biology I|General Chemistry I|Introduction to Microbiology|Biology Practical I|Mathematics for Biologists|General Biology II|Microbial Diversity|Cell Biology|Biology Practical II|Introductory Biochemistry|General Bacteriology|Mycology|Virology|Microbial Physiology|Microbiological Techniques|Immunology I|Food Microbiology|Environmental Microbiology|Microbial Genetics|Parasitology" },
      ] },
    ],
  },
  {
    code: "FEN", name: "Faculty of Engineering",
    departments: [
      { code: "CVE", name: "Department of Civil Engineering", programmes: [
        { name: "B.Eng. Civil Engineering", years: 5, prefix: "CVE", c: "Engineering Mathematics I|Engineering Drawing|Introduction to Civil Engineering|General Physics for Engineers|Workshop Practice|Engineering Mathematics II|Engineering Materials|Basic Surveying|Applied Mechanics|Computer Programming for Engineers|Strength of Materials I|Fluid Mechanics I|Engineering Surveying|Structural Analysis I|Engineering Mathematics III|Soil Mechanics I|Hydraulics|Building Construction Technology|Engineering Geology|Strength of Materials II" },
      ] },
      { code: "EEE", name: "Department of Electrical and Electronic Engineering", programmes: [
        { name: "B.Eng. Electrical and Electronic Engineering", years: 5, prefix: "EEE", c: "Engineering Mathematics I|Basic Electricity|Engineering Drawing|General Physics for Engineers|Workshop Practice|Engineering Mathematics II|Circuit Theory I|Introduction to Electronics|Engineering Materials|Computer Programming for Engineers|Circuit Theory II|Analogue Electronics I|Electromagnetic Fields|Digital Electronics|Engineering Mathematics III|Electrical Machines I|Signals and Systems|Network Analysis|Measurement and Instrumentation|Engineering Statistics" },
      ] },
      { code: "MEE", name: "Department of Mechanical Engineering", programmes: [
        { name: "B.Eng. Mechanical Engineering", years: 5, prefix: "MEE", c: "Engineering Mathematics I|Engineering Drawing|Introduction to Mechanical Engineering|General Physics for Engineers|Workshop Practice|Engineering Mathematics II|Engineering Materials|Applied Mechanics|Introduction to Thermodynamics|Computer Programming for Engineers|Thermodynamics I|Strength of Materials I|Fluid Mechanics I|Manufacturing Processes|Engineering Mathematics III|Mechanics of Machines|Machine Drawing and Design|Heat Transfer I|Materials Science|Engineering Statistics" },
      ] },
      { code: "CPE", name: "Department of Computer Engineering", programmes: [
        { name: "B.Eng. Computer Engineering", years: 5, prefix: "CPE", c: "Engineering Mathematics I|Introduction to Computer Engineering|Engineering Drawing|General Physics for Engineers|Programming in C|Engineering Mathematics II|Basic Electricity and Circuits|Digital Logic Design|Engineering Materials|Object-Oriented Programming|Data Structures|Microprocessor Systems|Circuit Theory II|Computer Organisation|Engineering Mathematics III|Operating Systems|Embedded Systems I|Signals and Systems|Database Systems|Computer Networks I" },
      ] },
      { code: "CHE", name: "Department of Chemical Engineering", programmes: [
        { name: "B.Eng. Chemical Engineering", years: 5, prefix: "CHE", c: "Engineering Mathematics I|General Chemistry I|Engineering Drawing|Introduction to Chemical Engineering|General Physics for Engineers|Engineering Mathematics II|Organic Chemistry for Engineers|Engineering Materials|Computer Programming for Engineers|General Chemistry II|Chemical Engineering Thermodynamics I|Fluid Flow|Material and Energy Balances|Physical Chemistry for Engineers|Engineering Mathematics III|Heat Transfer|Chemical Reaction Engineering I|Mass Transfer I|Process Instrumentation|Engineering Statistics" },
      ] },
    ],
  },
  {
    code: "FMS", name: "Faculty of Management and Social Sciences",
    departments: [
      { code: "ACC", name: "Department of Accounting", programmes: [
        { name: "B.Sc. Accounting", years: 4, prefix: "ACC", c: "Principles of Accounting I|Introduction to Business|Microeconomics I|Business Mathematics|Communication Skills|Principles of Accounting II|Macroeconomics I|Business Statistics|Introduction to Law|Computer Applications in Business|Financial Accounting I|Cost Accounting I|Business Law I|Corporate Finance Basics|Quantitative Methods|Financial Accounting II|Management Accounting I|Taxation I|Auditing Principles|Accounting Information Systems" },
      ] },
      { code: "ECO", name: "Department of Economics", programmes: [
        { name: "B.Sc. Economics", years: 4, prefix: "ECO", c: "Principles of Economics I|Mathematics for Economists|Introduction to Sociology|Economic History of Nigeria|Communication Skills|Principles of Economics II|Statistics for Economists I|Introduction to Political Economy|Calculus for Economics|Introduction to Accounting|Microeconomic Theory I|Macroeconomic Theory I|Mathematical Economics I|Statistics for Economists II|Development Economics I|Microeconomic Theory II|Macroeconomic Theory II|Econometrics I|Public Finance I|Money and Banking" },
      ] },
      { code: "BUS", name: "Department of Business Administration", programmes: [
        { name: "B.Sc. Business Administration", years: 4, prefix: "BUS", c: "Introduction to Business Administration|Principles of Management|Business Mathematics|Microeconomics|Communication Skills|Organisational Behaviour I|Principles of Marketing|Business Statistics|Principles of Accounting|Introduction to Entrepreneurship|Human Resource Management|Marketing Management|Business Law|Operations Management I|Business Research Methods|Financial Management I|Organisational Behaviour II|Small Business Management|Business Ethics and Society|Management Information Systems" },
      ] },
      { code: "MAC", name: "Department of Mass Communication", programmes: [
        { name: "B.Sc. Mass Communication", years: 4, prefix: "MAC", c: "Introduction to Mass Communication|Fundamentals of Journalism|Writing for the Media I|Introduction to Sociology|Communication Skills|History of Nigerian Media|Principles of Public Relations|Introduction to Broadcasting|Writing for the Media II|Media and Society|News Writing and Reporting|Radio Production|Principles of Advertising|Communication Theories|Photojournalism|Television Production|Feature Writing|Media Law and Ethics|Research Methods in Communication|Digital Media Practice" },
      ] },
      { code: "POL", name: "Department of Political Science", programmes: [
        { name: "B.Sc. Political Science", years: 4, prefix: "POL", c: "Introduction to Political Science|Introduction to Sociology|Nigerian Government and Politics I|Introduction to Economics|Communication Skills|Introduction to Political Theory|Nigerian Government and Politics II|Introduction to International Relations|Introduction to Statistics|Logic and Philosophy|Comparative Politics I|Local Government Administration|Political Ideologies|Research Methods in Political Science|Public Administration I|Comparative Politics II|International Organisations|Nigerian Foreign Policy|Political Sociology|Federalism and Governance" },
      ] },
      { code: "SLB", name: "St Luke Business School", programmes: [
        { name: "Master of Business Administration (MBA)", years: 2, prefix: "MBA", level: "postgraduate", c: "Financial Accounting for Managers|Managerial Economics|Leadership and Organisational Behaviour|Quantitative Methods for Management|Marketing Management|Corporate Finance|Operations Management|Strategic Management I|Business Ethics and Governance|Entrepreneurship and Innovation|Strategic Management II|Negotiation and Decision Making|Digital Transformation|Managing Human Capital|Supply Chain Management|International Business|Investment Management|Business Analytics|Corporate Strategy Capstone|Applied Research Project in Business" },
        { name: "Executive MBA (EMBA)", years: 2, prefix: "EMB", level: "postgraduate", c: "Executive Leadership|Accounting for Decision Makers|Economics for Executives|Managing Teams and Culture|Executive Communication|Corporate Finance for Executives|Marketing Strategy|Operations and Process Excellence|Strategic Thinking|Technology and Innovation Management|Global Strategy|Mergers, Acquisitions and Restructuring|Leading Change|Risk and Crisis Management|Public Policy and Business|Strategic Leadership Seminar|Private Equity and Venture Finance|Corporate Governance and Ethics|Analytics for Executives|Executive Capstone Project" },
        { name: "Doctor of Business Administration (DBA)", years: 3, prefix: "DBA", level: "postgraduate", c: "Foundations of Management Research|Quantitative Research Methods|Qualitative Research Methods|Philosophy of Business Research|Academic Writing and Publishing|Advanced Organisational Theory|Advanced Strategic Management|Econometrics for Business|Research Design Seminar|Literature Review Workshop|Doctoral Seminar in Leadership|Doctoral Seminar in Finance|Advanced Research Methods|Dissertation Proposal Development|Applied Research Practice|Doctoral Seminar in Strategy|Teaching and Learning in Business Education|Research Ethics and Integrity|Dissertation Research I|Dissertation Research II" },
      ] },
    ],
  },
  {
    code: "FLW", name: "Faculty of Law",
    departments: [
      { code: "LAW", name: "Department of Law", programmes: [
        { name: "LL.B. Law", years: 5, prefix: "LAW", c: "Legal Method I|Nigerian Legal System|Constitutional Law I|Law of Contract I|Introduction to Jurisprudence|Legal Method II|Constitutional Law II|Law of Contract II|Law of Torts I|Nigerian Customary Law I|Criminal Law I|Law of Torts II|Property Law I|Administrative Law I|Legal Research and Writing|Criminal Law II|Property Law II|Nigerian Customary Law II|Law of Evidence I|Commercial Law I" },
      ] },
    ],
  },
  {
    code: "FAH", name: "Faculty of Arts and Humanities",
    departments: [
      { code: "ENG", name: "Department of English and Literary Studies", programmes: [
        { name: "B.A. English and Literary Studies", years: 4, prefix: "ENG", c: "Introduction to Literary Studies|Grammar and Usage|Introduction to Poetry|African Oral Literature|Communication Skills|Introduction to Prose Fiction|Introduction to Drama|English Phonetics and Phonology|Introduction to Linguistics|Literary Appreciation|African Prose|Shakespeare I|Literary Criticism I|Nigerian Poetry|Syntax of English|African Drama|Shakespeare II|Literary Criticism II|Creative Writing|Stylistics" },
      ] },
      { code: "HIS", name: "Department of History and International Studies", programmes: [
        { name: "B.A. History and International Studies", years: 4, prefix: "HIS", c: "Introduction to History|Pre-colonial West Africa I|Introduction to International Relations|Historical Methods|Communication Skills|Pre-colonial West Africa II|History of Nigeria to 1800|World History to 1500|Introduction to Archaeology|Economic History of Africa|Colonial Nigeria|History of Europe 1500-1800|Historiography|Igbo History and Culture|Diplomatic History I|Nigeria since Independence|Africa and the World Wars|Foreign Policy Analysis|Oral Tradition and History|Diplomatic History II" },
      ] },
      { code: "REL", name: "Department of Religious Studies", programmes: [
        { name: "B.A. Religious Studies", years: 4, prefix: "REL", c: "Introduction to Religious Studies|Old Testament Survey|Introduction to African Traditional Religion|Introduction to Philosophy|Communication Skills|New Testament Survey|Introduction to Islam|History of Christianity I|Religion and Society|Ethics and Morality|Biblical Hebrew I|Comparative Religion|History of Christianity II|Sociology of Religion|Pastoral Care and Counselling|Biblical Greek I|Religion and Politics in Nigeria|Church Administration|Theology of Peace and Reconciliation|Research Methods in Religion" },
      ] },
      { code: "LIN", name: "Department of Linguistics", programmes: [
        { name: "B.A. Linguistics", years: 4, prefix: "LIN", c: "Introduction to Linguistics|English Phonetics|Grammar of English|Igbo Language Studies I|Communication Skills|Phonology|Morphology|Introduction to Semantics|Igbo Language Studies II|Language and Society|Syntax I|Sociolinguistics|Applied Linguistics|Discourse Analysis|Language Acquisition|Syntax II|Psycholinguistics|Pragmatics|Language Planning and Policy|Computational Linguistics" },
      ] },
    ],
  },
  {
    code: "FHS", name: "Faculty of Health Sciences",
    departments: [
      { code: "NSC", name: "Department of Nursing Science", programmes: [
        { name: "B.N.Sc. Nursing Science", years: 5, prefix: "NSC", c: "Anatomy I|Physiology I|Introduction to Nursing Science|Fundamentals of Nursing I|Medical Biochemistry|Anatomy II|Physiology II|Fundamentals of Nursing II|Behavioural Science|Introduction to Community Health|Medical-Surgical Nursing I|Pharmacology I|Microbiology and Parasitology|Nutrition for Nurses|Health Assessment|Medical-Surgical Nursing II|Pharmacology II|Pathophysiology|Maternal and Child Health I|Nursing Ethics and Professionalism" },
      ] },
      { code: "MLS", name: "Department of Medical Laboratory Science", programmes: [
        { name: "B.MLS Medical Laboratory Science", years: 5, prefix: "MLS", c: "General Chemistry I|General Biology I|Introduction to Medical Laboratory Science|Anatomy I|Physics for Health Sciences|Physiology I|Biochemistry I|General Biology II|Medical Laboratory Safety and Ethics|Anatomy II|Haematology I|Medical Microbiology I|Clinical Chemistry I|Histopathology Techniques I|Immunology I|Haematology II|Medical Microbiology II|Clinical Chemistry II|Medical Parasitology|Blood Transfusion Science I" },
      ] },
      { code: "PUB", name: "Department of Public Health", programmes: [
        { name: "B.Sc. Public Health", years: 4, prefix: "PUB", c: "Introduction to Public Health|Human Biology|Introduction to Epidemiology|Health Education Basics|Communication Skills|Anatomy and Physiology|Principles of Community Health|Introduction to Biostatistics|Nutrition and Health|Health Systems in Nigeria|Epidemiology I|Environmental Health I|Biostatistics I|Health Promotion|Maternal and Child Health|Epidemiology II|Occupational Health|Health Policy and Planning|Infectious Disease Control|Research Methods in Public Health" },
      ] },
      { code: "NUT", name: "Department of Nutrition and Dietetics", programmes: [
        { name: "B.Sc. Nutrition and Dietetics", years: 4, prefix: "NUT", c: "General Biology I|General Chemistry I|Introduction to Nutrition|Human Anatomy|Communication Skills|Physiology|Organic Chemistry Basics|Food Science I|Introductory Biochemistry|Nutrition and Health|Human Nutrition I|Food Chemistry|Nutritional Biochemistry|Community Nutrition|Food Microbiology|Human Nutrition II|Dietetics I|Food Processing and Preservation|Nutritional Assessment|Nutrition Education and Counselling" },
      ] },
    ],
  },
];

// Holds the Admissions Office only (no programmes).
export const ADMIN_FACULTY = { code: "UAD", name: "University Administration" };
export const ADMISSIONS_DEPT = { code: "ADM", name: "Admissions Office" };

// Annual school fee per year of study, by faculty (NGN). Postgraduate
// programmes (St Luke Business School) are priced per programme below.
export const SCHOOL_FEE_BY_FACULTY = { FSC: 250000, FEN: 320000, FMS: 280000, FLW: 350000, FAH: 220000, FHS: 380000 };
export const SCHOOL_FEE_PG = { MBA: 1800000, EMB: 2400000, DBA: 2800000 };
export const FEES = { applicationUg: 10000, applicationPg: 25000, acceptance: 50000 };

// Name pools (fictitious combinations).
export const FIRST_M = ["Chukwuemeka", "Obinna", "Ifeanyi", "Nnamdi", "Chidi", "Emeka", "Kelechi", "Uchenna", "Tochukwu", "Ikenna", "Onyekachi", "Chibuike", "Somtochukwu", "Arinze", "Ugochukwu", "Nwabueze", "Ebuka", "Kenechukwu", "Chinedu", "Okechukwu", "Adebayo", "Tunde", "Segun", "Femi", "Ibrahim", "Musa", "Abubakar", "Emmanuel", "Daniel", "Samuel", "Peter", "Godwin", "Ekene", "Ositadimma", "Munachimso", "Chimaobi"];
export const FIRST_F = ["Ngozi", "Chioma", "Adaeze", "Amaka", "Ifeoma", "Nkechi", "Uchechi", "Ogechi", "Chinwe", "Oluchi", "Ezinne", "Nneka", "Obiageli", "Chiamaka", "Somkelechi", "Kosisochukwu", "Ngozika", "Ujunwa", "Ebere", "Nnenna", "Adaobi", "Blessing", "Grace", "Favour", "Funmilayo", "Aisha", "Zainab", "Hauwa", "Mary", "Esther", "Rita", "Precious", "Ijeoma", "Onyinye", "Chidinma", "Uloma"];
export const SURNAMES = ["Okonkwo", "Eze", "Nwosu", "Okafor", "Nnamani", "Ugwu", "Agu", "Onyeama", "Chukwu", "Obi", "Nwankwo", "Ezeh", "Ani", "Asogwa", "Aneke", "Ogbu", "Nweke", "Okeke", "Ibe", "Mbah", "Odo", "Ezugwu", "Attah", "Orji", "Iloh", "Nnaji", "Egbo", "Oha", "Ozioko", "Onwudiwe", "Ikeme", "Ekwueme", "Madu", "Umeh", "Anyanwu", "Ibekwe", "Adeyemi", "Balogun", "Bello", "Danjuma", "Ogundele", "Etim", "Effiong", "Okoro", "Duru", "Uzor", "Nwafor", "Emeka-Obi", "Onuoha", "Ifeanyi-Eze"];
