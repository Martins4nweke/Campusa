// Ossevia Study: the lab used inside a live lecture needs to know the lecture code to ask the server for speech.
// StudyLive sets it while the lecturer is hosting; it is empty in the solo Study lab (no Voice there).
let code = "";
export const setStudyLiveCode = (c) => { code = c || ""; };
export const getStudyLiveCode = () => code;
