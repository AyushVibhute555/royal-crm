export const FIRST_NAMES = [
  "Aarav", "Aditi", "Akshay", "Ananya", "Aravind", "Ashwin", "Bhavana", "Chetan",
  "Deepak", "Divya", "Ganesh", "Gaurav", "Harish", "Ishaan", "Kavya", "Keerthi",
  "Kiran", "Lakshmi", "Madhav", "Manjunath", "Meghana", "Mohan", "Nagaraj", "Nandini",
  "Nikhil", "Nisha", "Pavan", "Pooja", "Prakash", "Prashanth", "Priya", "Puneeth",
  "Raghavendra", "Rahul", "Rajesh", "Rakshith", "Ramesh", "Rashmi", "Ravi", "Revathi",
  "Rohan", "Sachin", "Sandhya", "Sanjay", "Shalini", "Shankar", "Shilpa", "Shreya",
  "Siddharth", "Sindhu", "Sneha", "Srinivas", "Sudha", "Sumanth", "Sunil", "Suresh",
  "Swathi", "Tanvi", "Uday", "Vaishnavi", "Varun", "Venkatesh", "Vidya", "Vinay",
] as const;

export const LAST_NAMES = [
  "Gowda", "Hegde", "Kulkarni", "Murthy", "Nair", "Patil", "Rao", "Reddy",
  "Sharma", "Shetty", "Bhat", "Deshmukh", "Iyer", "Joshi", "Kamath", "Menon",
  "Naidu", "Pai", "Prabhu", "Raj", "Sastry", "Shenoy", "Subramanian", "Verma",
] as const;

export const LOCALITIES = [
  { name: "Whitefield", city: "Bengaluru", weight: 14 },
  { name: "Hebbal", city: "Bengaluru", weight: 11 },
  { name: "Yelahanka", city: "Bengaluru", weight: 12 },
  { name: "Devanahalli", city: "Bengaluru", weight: 10 },
  { name: "Sarjapur Road", city: "Bengaluru", weight: 10 },
  { name: "Electronic City", city: "Bengaluru", weight: 9 },
  { name: "Jayanagar", city: "Bengaluru", weight: 8 },
  { name: "Marathahalli", city: "Bengaluru", weight: 8 },
  { name: "Hoskote", city: "Bengaluru", weight: 5 },
  { name: "Mysuru", city: "Mysuru", weight: 6 },
  { name: "Hubballi", city: "Hubballi", weight: 3 },
  { name: "Dubai", city: "Dubai (NRI)", weight: 2 },
  { name: "Singapore", city: "Singapore (NRI)", weight: 1 },
  { name: "USA", city: "San Jose (NRI)", weight: 1 },
] as const;

export const LOST_REASONS = [
  "Budget mismatch",
  "Location too far from workplace",
  "Chose competitor layout",
  "Postponed purchase by 6+ months",
  "Unreachable after 5 attempts",
] as const;

export const CONVERSATION_SCRIPTS = [
  {
    lang: "en" as const,
    inbound1: "Hi, saw Royal Greens Devanahalli ad. Can you share plot sizes and price per sq ft?",
    outbound1: "Hello! Royal Greens offers 30x40, 30x50, and 40x60 RERA-registered plots starting ₹4,200/sq ft. Sharing the brochure now.",
    inbound2: "Thanks! Is Sunday morning site visit available with pickup from Hebbal?",
    outbound2: "Yes, we have 10:30 AM and 3:00 PM cab slots from Hebbal Flyover. Shall I reserve 10:30 AM for you?",
  },
  {
    lang: "kn" as const,
    inbound1: "ನಮಸ್ಕಾರ, ಮೈಸೂರು ರಾಯಲ್ ಹೆರಿಟೇಜ್ ಲೇಔಟ್ ಬಗ್ಗೆ ಮಾಹಿತಿ ಬೇಕಿತ್ತು. ಬೆಲೆ ಎಷ್ಟು?",
    outbound1: "ನಮಸ್ಕಾರ! ರಾಯಲ್ ಹೆರಿಟೇಜ್ ಲೇಔಟ್ (RERA: PRM/KA/RERA/DEMO/0002) ನಿವೇಶನಗಳು ಚದರ ಅಡಿಗೆ ₹2,850 ರಿಂದ ಪ್ರಾರಂಭವಾಗುತ್ತವೆ.",
    inbound2: "ಈ ವಾರಾಂತ್ಯದಲ್ಲಿ ಸೈಟ್ ವಿಸಿಟ್ ಮಾಡಬಹುದೇ?",
    outbound2: "ಖಂಡಿತ! ಶನಿವಾರ ಅಥವಾ ಭಾನುವಾರ ಬೆಳಿಗ್ಗೆ 10 ಗಂಟೆಗೆ ಭೇಟಿ ವ್ಯವಸ್ಥೆ ಮಾಡಬಹುದೇ?",
  },
  {
    lang: "hi" as const,
    inbound1: "Namaste, airport road ke paas plotted project ki details aur loan eligibility batayiye.",
    outbound1: "Namaste! Royal Greens Devanahalli BIAAPA & RERA approved hai, leading banks se 75% plot loan milta hai.",
    inbound2: "Weekend visit schedule kar dijiye, 30x40 corner plot dekhna hai.",
    outbound2: "Bilkul, Sunday 11 AM slot confirm kar diya hai aur location pin bhej raha hoon.",
  },
  {
    lang: "en" as const,
    inbound1: "Looking at 2-acre managed farmland in Royal Farms Gundlupet for weekend stays. Is drip irrigation included?",
    outbound1: "Yes! Every 1 to 5 acre parcel includes solar fencing, drip irrigation, and caretaker maintenance. RERA is not applicable as agricultural land.",
    inbound2: "Please share survey map and weekend group trip dates from Bengaluru.",
    outbound2: "Sending the parcel map and this Saturday's 7:00 AM Bengaluru–Gundlupet estate tour itinerary.",
  },
] as const;
