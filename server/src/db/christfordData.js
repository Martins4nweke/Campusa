// ChristFord University - DEMO DATA catalogue.
// Everything here is fictitious: people, courses' lecturers, bank details.
// Used by seedChristford.js; remove it all again with clearChristford.js.
//
// All e-mail addresses are "plus addresses" of one real mailbox, so every
// message the app sends lands in one inbox:   martins.nweke+cfu.<tag>@gmail.com

export const MAILBOX = "martins.nweke";
export const mail = (tag) => `${MAILBOX}+cfu.${tag}@gmail.com`;

export const INSTITUTION = {
  name: "ChristFord University",
  shortName: "CFU",
  emailDomain: "gmail.com",
  bankName: "Demo Bank Plc",
  bankAccountName: "ChristFord University Demo Account",
  bankAccountNumber: "0000000002",
  contactPhone: "+234 800 000 0002",
  contactAddress: "Admissions Office, ChristFord University, Enugu, Nigeria",
  applicationCloseDate: "2027-12-12",
};

export const FEES = {
  acceptance: 50000, applicationUg: 10000, applicationPg: 25000,
  studentTranscript: 5000, officialNational: 15000, officialAfrica: 40000, officialAmerica: 60000, officialEurope: 55000, officialAsia: 50000,
  academicVerification: 20000,
};

// Annual school fee (NGN) per year of study.
export const SCHOOL_FEE = { FBM: 300000, FST: 350000 };
export const SCHOOL_FEE_PG = { MBA: 1800000, EBA: 2200000, DBA: 2800000 };

// ---- Structure ----------------------------------------------------------------------
// lecturers[0] is the HOD. Course i is coordinated by lecturers[i] and
// co-lectured by lecturers[(i+1) % 4], so every lecturer teaches two courses.
// students: 5 per department, all 200 level, admitted 2025.
export const FACULTIES = [
  {
    code: "FBM", name: "Faculty of Business and Management",
    dean: { name: "Prof. Chukwuemeka Ibe", tag: "dean.fbm" },
    departments: [
      {
        code: "BUS", name: "Department of Business Administration",
        programme: { name: "B.Sc. Business Administration", years: 4, prefix: "BUS", degree: "Bachelor of Science (Business Administration)" },
        lecturers: ["Dr. Ifeanyi Okonkwo", "Mrs. Chiamaka Eze", "Mr. Nnamdi Onyema", "Ms. Ada Umeh"],
        courses: ["Principles of Management", "Organisational Behaviour I", "Marketing Management", "Business Law"],
        students: ["Somtochukwu Eze", "Adaora Nnamani", "Ugochukwu Idoko", "Nkiruka Ofor", "Ikenna Ozor"],
      },
      {
        code: "ACF", name: "Department of Accounting and Finance",
        programme: { name: "B.Sc. Accounting and Finance", years: 4, prefix: "ACF", degree: "Bachelor of Science (Accounting and Finance)" },
        lecturers: ["Dr. Amaka Nwankwo", "Mr. Emeka Obi", "Mrs. Ngozi Ugwu", "Mr. Tochukwu Agbo"],
        courses: ["Financial Accounting I", "Cost Accounting", "Corporate Finance Basics", "Business Taxation"],
        students: ["Chiamaka Ugwuanyi", "Obinna Ezema", "Ifunanya Chukwu", "Kosisochukwu Aneke", "Uchenna Odo"],
      },
    ],
  },
  {
    code: "FST", name: "Faculty of Science and Technology",
    dean: { name: "Prof. Ugochi Onwudiwe", tag: "dean.fst" },
    departments: [
      {
        code: "CSC", name: "Department of Computer Science",
        programme: { name: "B.Sc. Computer Science", years: 4, prefix: "CSC", degree: "Bachelor of Science (Computer Science)" },
        lecturers: ["Dr. Chukwudi Nnaji", "Ms. Ebere Mbah", "Mr. Kenechukwu Ani", "Dr. Obiageli Ede"],
        courses: ["Data Structures and Algorithms", "Object-Oriented Programming", "Database Systems I", "Computer Architecture"],
        students: ["Munachi Ibekwe", "Tobechukwu Anyanwu", "Oluchi Ekeh", "Chimaobi Eneh", "Zainab Bello"],
      },
      {
        code: "MST", name: "Department of Mathematics and Statistics",
        programme: { name: "B.Sc. Mathematics and Statistics", years: 4, prefix: "MST", degree: "Bachelor of Science (Mathematics and Statistics)" },
        lecturers: ["Prof. Uzoma Ekwueme", "Mrs. Ijeoma Asogwa", "Mr. Somto Nwafor", "Ms. Chinwe Attah"],
        courses: ["Real Analysis I", "Probability Theory I", "Linear Algebra II", "Statistical Inference I"],
        students: ["Emmanuella Ike", "Daberechi Oha", "Kamsiyochukwu Nze", "Ngozika Ede", "Ibrahim Musa"],
      },
    ],
  },
];

// The Business School: a department of the Faculty of Business and
// Management that offers only postgraduate programmes (no courses or
// students of its own yet - it exists for the advert and applications).
export const BUSINESS_SCHOOL = {
  code: "CBS", name: "ChristFord Business School", facultyCode: "FBM",
  hod: { name: "Prof. Obinna Ezeh", tag: "bschool" },
  programmes: [
    { name: "Master of Business Administration (MBA)", years: 2, prefix: "MBA", degree: "Master of Business Administration" },
    { name: "Executive Business Administration (EBA)", years: 2, prefix: "EBA", degree: "Executive Business Administration" },
    { name: "Doctor of Business Administration (DBA)", years: 3, prefix: "DBA", degree: "Doctor of Business Administration" },
  ],
  adverts: {
    MBA: ["MBA", "Master of Business Administration", "Applications open", "A two-year programme for ambitious managers and entrepreneurs.", ["2 years", "Evening and weekend classes", "Case-method teaching", "Industry mentors"]],
    EBA: ["EBA", "Executive Business Administration", "For senior leaders", "Built for working executives who want to lead at scale, one weekend module at a time.", ["2 years", "Weekend modules", "Senior-leader cohort", "Capstone with a live company"]],
    DBA: ["DBA", "Doctor of Business Administration", "Research doctorate", "A three-year applied doctorate for practitioners and scholars.", ["3 years", "Applied research", "Doctoral supervision", "Part-time"]],
  },
};

export const ADMIN_FACULTY = { code: "UAD", name: "University Administration" };
export const ADMISSIONS_DEPT = { code: "ADM", name: "Admissions Office" };

// ---- Role accounts (one per role) -------------------------------------------------------
export const ROLES = {
  vc: { name: "Prof. Adaeze Nwosu", tag: "vc" },            // signature reads "Prof. A. Nwosu"
  registrar: { name: "Dr. Ngozi Eze", tag: "registrar" },   // signature reads "Dr. Ngozi Eze"
  coordinator: { name: "Mrs. Ifeoma Obi", tag: "coordinator" },
  accounts: [
    { name: "Mr. Chidi Okafor", tag: "accounts" },          // head; signature reads "C. Okafor"
    { name: "Mrs. Blessing Udeh", tag: "accounts2" },
    { name: "Mr. Emeka Anozie", tag: "accounts3" },
  ],
  admissions: [
    { name: "Dr. Kelechi Madu", tag: "admissions" },        // HOD
    { name: "Ms. Amara Nnaji", tag: "admissions2" },
  ],
  exams: [
    { name: "Mr. Tobenna Agu", tag: "exams" },              // head
    { name: "Mrs. Ogechi Ani", tag: "exams2" },
  ],
};

// The student who has finished every level and is ready for a transcript.
export const GRADUATE = {
  name: "Nneka Obiora", deptCode: "CSC", year: 22, seq: 1,
  // [code, title, level, session, credit units, score]
  courses: [
    ["CSC 101", "Introduction to Computer Science", 100, "2022/2023", 3, 78],
    ["CSC 201", "Discrete Mathematics", 200, "2023/2024", 3, 74],
    ["CSC 301", "Operating Systems I", 300, "2024/2025", 3, 68],
    ["CSC 401", "Final Year Project", 400, "2025/2026", 6, 83],
  ],
};

// ---- Exams -------------------------------------------------------------------------------
// MCQ rows: [prompt, correct answer, wrong1, wrong2, wrong3]. The correct
// answer is moved to a different position for each question when seeded.
export const QUIZ = {
  "BUS 211": {
    ca: [
      ["Which function of management involves setting objectives and deciding how to achieve them?", "Planning", "Organising", "Leading", "Controlling"],
      ["Who is known as the father of scientific management?", "F. W. Taylor", "Henri Fayol", "Max Weber", "Elton Mayo"],
      ["Span of control refers to...", "the number of subordinates a manager directly supervises", "the length of a manager's tenure", "the budget a manager controls", "the number of departments in a firm"],
      ["A SWOT analysis examines...", "strengths, weaknesses, opportunities and threats", "sales, wages, output and turnover", "systems, workflows, objectives and tasks", "stock, warehouses, orders and transport"],
      ["Delegation is best described as...", "assigning authority and responsibility for tasks to subordinates", "doing every task personally", "dismissing weak performers", "reporting to the board"],
    ],
    main: [
      ["Management by Objectives (MBO) was popularised by...", "Peter Drucker", "Frederick Taylor", "Henri Fayol", "Douglas McGregor"],
      ["Which is a feature of a bureaucratic organisation?", "A clear hierarchy and written rules", "No division of labour", "Rules that change daily", "Decisions made by mood"],
      ["Theory X managers assume that workers...", "dislike work and need close supervision", "are naturally self-motivated", "seek extra responsibility", "work best alone"],
      ["Comparing actual performance with standards is the function of...", "Controlling", "Planning", "Staffing", "Directing"],
      ["Unity of command means that...", "each employee reports to one superior", "all employees do the same job", "one department runs the firm", "managers share one office"],
      ["Which of these is a strategic-level decision?", "Entering a new market", "Rostering this week's shifts", "Ordering stationery", "Fixing a printer"],
      ["Which need sits at the top of Maslow's hierarchy?", "Self-actualisation", "Safety", "Esteem", "Social"],
      ["A matrix structure combines...", "functional and project reporting lines", "two competing firms", "line and staff roles only", "product and price decisions"],
      ["A leader who decides alone and expects compliance is...", "autocratic", "democratic", "laissez-faire", "transformational"],
      ["Besides money, machines and materials, the key resource of management is...", "people (manpower)", "weather", "location", "luck"],
    ],
    // How many of the 10 main questions and 5 quiz questions each of the 5 students got right.
    scores: [[9, 5], [8, 4], [7, 4], [6, 3], [5, 2]],
  },
  "ACF 211": {
    main: [
      ["The accounting equation is...", "Assets = Liabilities + Equity", "Assets = Liabilities - Equity", "Equity = Assets + Liabilities", "Income = Assets - Cash"],
      ["Which account is increased by a debit?", "Expense", "Revenue", "Liability", "Capital"],
      ["Depreciation is...", "the allocation of an asset's cost over its useful life", "cash set aside to replace the asset", "a type of revenue", "an upward revaluation"],
      ["Which of these is a current asset?", "Inventory", "Land", "Patents", "A long-term loan"],
      ["The trial balance proves...", "that total debits equal total credits", "that the business made a profit", "that cash is sufficient", "that the business is solvent"],
      ["Accruals are...", "expenses incurred but not yet paid", "income received in advance", "the owner's drawings", "cash sales"],
    ],
    essays: [
      ["Explain the double-entry principle and illustrate it with the purchase of equipment for cash (N500,000).", "Award marks for: stating that every transaction has equal debit and credit effects (10); correct entry Dr Equipment / Cr Cash N500,000 (15); a clear explanation of why the accounting equation still balances (10)."],
      ["Distinguish between capital expenditure and revenue expenditure, giving two examples of each.", "Award marks for: a correct definition of each (10 + 10); two correct examples of each (15 in total)."],
    ],
  },
  "CSC 211": {
    ca: [
      ["Which data structure follows last-in, first-out order?", "Stack", "Queue", "Tree", "Graph"],
      ["What is the time complexity of binary search on a sorted array?", "O(log n)", "O(n)", "O(n squared)", "O(1)"],
      ["A queue removes elements from the...", "front", "rear", "middle", "position of choice"],
      ["Which structure best represents hierarchical data?", "Tree", "Stack", "Queue", "Array of integers"],
      ["What is the worst-case time of bubble sort?", "O(n squared)", "O(n log n)", "O(n)", "O(log n)"],
    ],
    main: [
      ["A linked-list node typically stores...", "data and a reference to the next node", "only data", "only an index", "a hash of the list"],
      ["Which traversal visits left subtree, root, then right subtree?", "In-order", "Pre-order", "Post-order", "Level-order"],
      ["A hash table offers average-case lookup in...", "O(1)", "O(n)", "O(log n)", "O(n squared)"],
      ["Merge sort follows which paradigm?", "Divide and conquer", "Greedy", "Backtracking", "Brute force"],
      ["How many edges does a complete graph on n vertices have?", "n(n-1)/2", "n", "n squared", "2n"],
      ["Breadth-first search uses a...", "queue", "stack", "heap", "hash set only"],
      ["A balanced binary search tree has height of about...", "log2(n)", "n", "n squared", "1"],
      ["Which sorting algorithm is stable?", "Merge sort", "Heap sort", "Selection sort", "Quick sort (in-place)"],
      ["Dijkstra's algorithm finds...", "shortest paths from a source in a weighted graph", "a minimum spanning tree", "all cycles", "a topological order"],
      ["Big-O notation describes...", "an upper bound on growth rate", "the exact running time", "a memory address", "the compile time"],
    ],
  },
  "MST 212": {
    ca: [
      ["What is the probability of an impossible event?", "0", "1", "0.5", "It is undefined"],
      ["If A and B are mutually exclusive, P(A or B) equals...", "P(A) + P(B)", "P(A) x P(B)", "P(A) - P(B)", "1"],
      ["A fair die is rolled. What is P(even number)?", "1/2", "1/3", "1/6", "2/3"],
      ["P(A | B) is defined as...", "P(A and B) / P(B)", "P(A) x P(B)", "P(A) / P(B)", "P(B | A)"],
      ["Events A and B are independent when...", "P(A and B) = P(A) x P(B)", "P(A and B) = 0", "P(A) = P(B)", "P(A or B) = 1"],
    ],
    main: [
      ["The expected value of a Bernoulli(p) variable is...", "p", "p squared", "1 - p", "p(1 - p)"],
      ["The variance of a Bernoulli(p) variable is...", "p(1 - p)", "p", "p squared", "1 - p"],
      ["The mean of a Binomial(n, p) variable is...", "np", "n / p", "p / n", "n + p"],
      ["A Poisson variable with parameter lambda has variance...", "lambda", "lambda squared", "1 / lambda", "the square root of lambda"],
      ["Bayes' theorem relates...", "P(A | B) to P(B | A)", "the mean to the variance", "the median to the mode", "the CDF to the range"],
      ["As x grows without bound, a CDF F(x) tends to...", "1", "0", "infinity", "0.5"],
      ["In how many ways can 2 items be chosen from 5?", "10", "20", "5", "25"],
      ["The standard normal distribution has mean and variance...", "0 and 1", "1 and 0", "0 and 0", "1 and 1"],
      ["If P(A) = 0.3, P(B) = 0.4 and A, B are independent, P(A and B) is...", "0.12", "0.7", "0.1", "0.34"],
      ["The expected value of a fair six-sided die roll is...", "3.5", "3", "4", "6"],
    ],
  },
};

// ---- Lecture notes ------------------------------------------------------------------------
export const LECTURES = {
  "CSC 211": [
    {
      title: "Week 1 - Stacks, Queues and Linked Lists", week: 1,
      notes: "STACKS, QUEUES AND LINKED LISTS\n\n1. Stack: last-in, first-out (LIFO). Operations: push, pop, peek. Uses: undo history, expression evaluation, function call management.\n2. Queue: first-in, first-out (FIFO). Operations: enqueue, dequeue. Uses: print jobs, task scheduling, breadth-first search.\n3. Singly linked list: each node holds data and a pointer to the next node. Insertion at the head is O(1); searching is O(n).\n4. Compare with arrays: arrays give O(1) indexing but costly insertion; linked lists give cheap insertion but no direct indexing.\n\nTask for next class: implement a stack using a linked list and test push/pop with at least five values.",
    },
    {
      title: "Week 2 - Trees and Binary Search", week: 2,
      notes: "TREES AND BINARY SEARCH\n\n1. A tree is a hierarchical structure: root, parent, child, leaf, height.\n2. Binary search tree (BST): left subtree holds smaller keys, right subtree larger keys.\n3. Traversals: in-order (left, root, right) returns keys in sorted order; pre-order and post-order are used for copying and deleting trees.\n4. A balanced BST has height about log2(n), so search, insert and delete cost O(log n).\n\nTask for next class: draw the BST built from 40, 20, 60, 10, 30, 50, 70 and list its in-order traversal.",
    },
  ],
  "MST 212": [
    {
      title: "Week 1 - Sample Spaces, Events and Axioms", week: 1,
      notes: "SAMPLE SPACES, EVENTS AND AXIOMS OF PROBABILITY\n\n1. Sample space S: the set of all possible outcomes. An event is a subset of S.\n2. Axioms: P(A) >= 0; P(S) = 1; for mutually exclusive events P(A or B) = P(A) + P(B).\n3. Consequences: P(not A) = 1 - P(A); P(A or B) = P(A) + P(B) - P(A and B).\n4. Equally likely outcomes: P(A) = number of outcomes in A divided by the number in S.\n\nWorked example: a fair die is rolled. P(even) = 3/6 = 1/2.",
    },
    {
      title: "Week 2 - Conditional Probability and Independence", week: 2,
      notes: "CONDITIONAL PROBABILITY AND INDEPENDENCE\n\n1. Conditional probability: P(A | B) = P(A and B) / P(B), for P(B) > 0.\n2. Multiplication rule: P(A and B) = P(A | B) x P(B).\n3. Events A and B are independent when P(A and B) = P(A) x P(B).\n4. Bayes' theorem: P(A | B) = P(B | A) x P(A) / P(B).\n\nTask for next class: a test is 95% accurate and a condition affects 2% of people. Find the probability a person who tests positive has the condition.",
    },
  ],
};

// ---- Announcements and messages -----------------------------------------------------------
export const ANNOUNCEMENTS = {
  institution: [
    { by: "vc", audience: "both", role: "vc_registrar", signature: "From VC/Registrar", title: "Welcome to the 2026/2027 session", body: "On behalf of the management of ChristFord University, I welcome all students and staff to the 2026/2027 academic session. Lectures are in progress. Please complete your registration and keep to the academic calendar. We wish you a productive session." },
    { by: "accounts", audience: "students", role: "accounts", signature: "From Accounts", title: "School fees and semester registration", body: "Students who have paid first-semester fees should submit their payment reference on the Fees page so that Accounts can confirm it. Course registration opens only after your payment is confirmed. Contact the Accounts office with your receipt if your payment is not showing after 48 hours." },
    { by: "admissions", audience: "both", role: "admissions", signature: "From Admission Office", title: "Applications are open until 12 December 2027", body: "The ChristFord Business School is now receiving applications for the MBA, EBA and DBA programmes, and the Admissions Office is receiving undergraduate applications. Applications close on 12 December 2027. Apply on the admissions portal." },
  ],
  faculty: [
    { facultyCode: "FBM", by: "dean.fbm", audience: "students", role: "dean", title: "Faculty of Business and Management: first-semester quizzes", body: "All students in the Faculty are reminded that the first-semester continuous-assessment quizzes carry 30% of the final grade. Check each course page for the quiz window." },
    { facultyCode: "FST", by: "dean.fst", audience: "students", role: "dean", title: "Faculty of Science and Technology: laboratory safety", body: "All students must read the laboratory and computer-room safety rules on the faculty notice board before their first practical session." },
  ],
  department: [
    { deptCode: "BUS", by: "BUS.0", role: "hod", title: "Business Administration: result approval", body: "First-semester results for Principles of Management have been submitted to the HOD for approval. Students may check provisional scores on their course page." },
    { deptCode: "CSC", by: "CSC.0", role: "hod", title: "Computer Science: departmental meeting", body: "All 200-level Computer Science students should be in the department seminar room on Friday at 10:00 for the departmental briefing." },
  ],
  course: [
    { code: "CSC 211", by: "coord", title: "Quiz 1 is open", body: "The Data Structures quiz is now open on your course page. You have 30 minutes once you start. Read the Week 1 and Week 2 lecture notes first." },
    { code: "MST 212", by: "coord", title: "Week 1 lecture and notes", body: "The Week 1 lecture on sample spaces and events is scheduled. Lecture notes are already uploaded. Please read them before class." },
    { code: "ACF 211", by: "coord", title: "Exam submitted: marking in progress", body: "Thank you for submitting the Financial Accounting I examination. The essay questions are being marked and results will be released after approval." },
    { code: "BUS 211", by: "co", title: "Results sent to the HOD", body: "Principles of Management results have been submitted to the Head of Department for approval." },
  ],
};

export const COURSE_CHAT = {
  "CSC 211": [["coord", "Welcome to CSC 211. Notes for Weeks 1 and 2 are uploaded under Lectures."], ["co", "Remember: the quiz is open for 30 minutes after you start it, so choose a quiet time."]],
  "MST 212": [["coord", "Welcome to MST 212. Please read the Week 1 notes before the live class."]],
};

export const STUDENT_MESSAGES = [
  { course: "CSC 211", student: 0, from: "student", body: "Good afternoon, sir. Will the quiz cover linked lists or only stacks and queues?" },
  { course: "CSC 211", student: 0, from: "staff", body: "Good afternoon. The quiz covers stacks, queues, linked lists and the Week 2 tree material." },
  { course: "MST 212", student: 1, from: "student", body: "Good morning, ma. Can I attend the live class from my phone?" },
  { course: "MST 212", student: 1, from: "staff", body: "Yes. Use the join code on your course page and allow camera and microphone access." },
];

// ---- Applicant name pools -----------------------------------------------------------------
export const APPLICANT_FIRST = ["Chinaza", "Ebuka", "Ngozi", "Ifeanyi", "Amarachi", "Kelechi", "Tochi", "Nkem", "Obiora", "Chioma", "Uzoamaka", "Emeka", "Ada", "Chidera", "Nonso", "Ogechi", "Ifeoma", "Chibuzor", "Ugonna", "Nwamaka"];
export const APPLICANT_LAST = ["Okoro", "Nwabueze", "Ezeani", "Ugochukwu", "Anozie", "Onwuka", "Nwoye", "Obiano", "Ezekwesili", "Nwagu", "Oparaocha", "Ikeme", "Ozoemena", "Nzewi", "Okpara", "Eneje"];
