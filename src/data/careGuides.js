const appointmentSource = { title: 'NHS: preparing questions for your appointment', url: 'https://www.nhs.uk/nhs-services/gps/what-to-ask-your-doctor/' };
const therapySource = { title: 'CNWL NHS: assessment and talking therapy FAQs', url: 'https://talkingtherapies.cnwl.nhs.uk/faqs' };
const pelvicSource = { title: 'Royal Berkshire NHS: understanding chronic pelvic pain (PDF)', url: 'https://www.royalberkshire.nhs.uk/media/1grbc0yw/chronic-pelvic-pain.pdf' };
const medicationSource = { title: 'NHS: antidepressants and side effects', url: 'https://www.nhs.uk/medicines/antidepressants/' };
const assessmentSource = { title: 'Hertfordshire Partnership NHS: what to expect at your appointment', url: 'https://www.hpft.nhs.uk/service-users/your-appointment-what-to-expect/' };

export const CARE_SECTIONS = {
  rehabilitation: {
    label: 'Rehabilitation', specialty: 'Rehabilitation Specialist',
    intro: 'Understand your concern, explore the support available, and take the next step when you feel ready.',
    approachTitle: 'Recovery starts with understanding you',
    approachIntro: 'Your comfort, daily routine and personal goals help shape the conversation. A programme is discussed after assessment.',
    approach: [
      ['Listen first', 'Tell us what feels difficult and what you would like to get back to. You can ask for a pause or clarification.'],
      ['Assess together', 'Discuss your symptoms, health history and previous care. Your clinician may recommend an in-person assessment.'],
      ['Agree on a plan', 'Talk through suitable options, achievable goals and any practice between sessions before deciding together.'],
      ['Review and adjust', 'Discuss what feels manageable, what has changed and what needs a different approach. Timelines vary.'],
    ],
  },
  psychiatry: {
    label: 'Psychiatry', specialty: 'Psychiatrist',
    intro: 'You do not need to have a diagnosis or the perfect words to begin. Explore what a first conversation could look like.',
    approachTitle: 'We listen first. You have a voice in your care.',
    approachIntro: 'A consultation is a space to understand what you are going through and discuss the next steps together.',
    approach: [
      ['Start where you are', 'Explain what has brought you here, in your own words. It is okay to say you are unsure where to start.'],
      ['Look at the whole picture', 'Your psychiatrist may ask about mood, sleep, physical health, medicines and the effect on everyday life.'],
      ['Understand your choices', 'Discuss the assessment and suitable options, which may include therapy, medication or further evaluation.'],
      ['Plan the next conversation', 'Ask when to follow up, what changes to look out for and who to contact if you need help before then.'],
    ],
  },
};

export const CARE_GUIDES = [
  {
    section: 'rehabilitation', slug: 'pelvic-pain-and-recovery', title: 'Pelvic pain & physical recovery', icon: 'heart',
    summary: 'Pain, tightness, discomfort with intimacy, or questions about returning to activity after a procedure.',
    reassurance: 'Your pain deserves to be heard. You can talk about discomfort without having to push through it.',
    experiences: ['Sitting, movement or intimacy feels uncomfortable.', 'You feel tense or worried about pain returning.', 'You want guidance after a procedure before returning to your usual activities.'],
    assessment: 'Your specialist asks where and when discomfort occurs, what affects it, and about previous investigations or procedures. Pelvic pain can have different causes; an examination or referral may be needed before rehabilitation is appropriate.',
    options: [['Understand the cause', 'Review existing reports and discuss whether medical or in-person assessment is needed.'], ['Tailored physical support', 'A pelvic health physiotherapist may discuss relaxation, movement or strengthening based on assessment. The same exercise is not suitable for everyone.'], ['Return at your pace', 'Agree on activity goals and review symptoms. After a procedure, your treating clinician’s restrictions guide the plan.']],
    firstSession: 'Start by describing an activity you would like to feel more comfortable doing. Ask which assessments can happen online and which need an in-person visit. Any proposed examination should be explained and requires your consent.',
    preparation: ['Bring relevant reports and any post-procedure instructions.', 'Note when discomfort happens and what makes it better or worse.', 'Write down your questions about movement, intimacy and recovery.'],
    progress: 'Review comfort and everyday activities with your clinician, rather than working towards a fixed recovery date. Tell them if practice is painful or symptoms change.',
    faqs: [['Will everyone be asked to do pelvic floor exercises?', 'No. Your clinician should assess whether relaxation, strengthening, another approach or further investigation is appropriate.'], ['Can everything be assessed online?', 'No. Your specialist may recommend a physical examination or an in-person physiotherapy appointment.'], ['Can I involve my partner?', 'You can ask to include a partner in part of the conversation if that feels helpful. Your consent and comfort come first.']],
    sources: [pelvicSource, appointmentSource],
  },
  {
    section: 'rehabilitation', slug: 'habit-and-digital-support', title: 'Habits & digital wellbeing', icon: 'detox',
    summary: 'Explore support when pornography use or digital habits feel difficult to manage or affect everyday life.',
    reassurance: 'The conversation starts with the impact on your life and the changes you want, without judgement or labels.',
    experiences: ['Screen habits interfere with sleep, work or time with others.', 'You have tried to change a pattern but find it difficult to sustain.', 'You would like to discuss worry, shame or relationship concerns around a habit.'],
    assessment: 'Talk through what happens before and after the habit, how often it affects your routine, and what you have already tried. Assessment explores your concerns and goals without assuming that a particular behaviour means you have a disorder.',
    options: [['Map your routine', 'Discuss situations in which the habit becomes difficult to manage and the effect on your day.'], ['Explore psychological support', 'Ask whether talking therapy and practical between-session tasks could fit your goals.'], ['Build a workable plan', 'Agree on realistic changes and discuss how to respond when a plan feels difficult to follow.']],
    firstSession: 'You can begin with the everyday impact rather than intimate details. Ask your clinician about their approach, the support they offer and how you will decide whether it is helping.',
    preparation: ['Think about one change you would like support with.', 'Note what you have tried and what felt difficult.', 'Bring questions about session frequency, fees and confidentiality.'],
    progress: 'Review your agreed goals and how the changes fit your routine. A difficult week is something to discuss and learn from; it does not need to end the conversation.',
    faqs: [['Do I need to decide on a programme before speaking to someone?', 'No. An assessment is a chance to ask questions and discuss whether the available support fits your needs.'], ['Will I have to share explicit details?', 'You can ask why a question is relevant and explain what you feel ready to discuss. Your clinician can explain what information helps assessment.'], ['Is there a fixed time to change a habit?', 'There is no single timeline for everyone. Goals and review points should be agreed with your clinician.']],
    sources: [therapySource, appointmentSource],
  },
  {
    section: 'rehabilitation', slug: 'stress-sleep-and-routine', title: 'Stress, sleep & daily routine', icon: 'routine',
    summary: 'Understand the next steps when stress, poor sleep or low energy make your routine harder to manage.',
    reassurance: 'You do not have to change everything at once. Start with what feels hardest in your day.',
    experiences: ['It is difficult to switch off or maintain a sleep routine.', 'Your energy makes everyday activities harder.', 'You want support building changes that fit work and home life.'],
    assessment: 'Discuss sleep, daily demands, health history, medicines and the impact on your routine. Your clinician can advise whether a medical assessment or another specialist is needed before choosing a programme.',
    options: [['Clarify your needs', 'Describe what a typical day looks like and choose a priority to discuss.'], ['Agree on practical support', 'Ask about suitable routine changes, psychological support or further assessment.'], ['Make room for review', 'Discuss what is realistic, what gets in the way and when to revisit the plan.']],
    firstSession: 'Bring a simple description of your day, including sleep and activity. You do not need a wearable device or a perfect record. Ask what can be addressed through rehabilitation and what may need medical review.',
    preparation: ['Note your usual sleep and waking times.', 'List medicines, existing conditions and any recent reports.', 'Think of one daily activity you would like to manage more comfortably.'],
    progress: 'Discuss sleep, energy and your chosen daily goals at review. The plan can change if it is not manageable or if another kind of support is needed.',
    faqs: [['Do I need hormone tests before booking?', 'Do not arrange tests just to use this guide. A clinician can discuss whether any investigation is appropriate after assessment.'], ['How is this different from psychiatry?', 'Rehabilitation focuses on function and recovery goals. A psychiatrist provides medical mental health assessment and treatment. Your clinician can help you choose the appropriate support.'], ['Does a programme guarantee better sleep or energy?', 'No. The cause, response to care and time needed differ between people. Discuss expectations before agreeing to a programme.']],
    sources: [assessmentSource, appointmentSource],
  },
  {
    section: 'psychiatry', slug: 'anxiety-and-intimacy', title: 'Anxiety, overthinking & intimacy', icon: 'intimacy',
    summary: 'Explore care when worry, performance pressure or relationship distress affects how you feel.',
    reassurance: 'You can start with “I have been worrying a lot” or “Intimacy feels stressful.” Your clinician can help guide the conversation.',
    experiences: ['You find it difficult to switch off from worries.', 'You feel under pressure before or during intimacy.', 'Worry affects confidence, relationships or everyday activities.'],
    assessment: 'Your psychiatrist may ask when the worry started, what it feels like, and how it affects your day. Physical health, sleep, medicines and previous support may also be discussed before recommending next steps.',
    options: [['Understand the assessment', 'Ask what may be contributing and whether any further assessment is needed.'], ['Discuss therapy', 'Explore whether psychological support is appropriate and what sessions might involve.'], ['Review medical options', 'Medication may be discussed when appropriate, alongside benefits, risks and your preferences.']],
    firstSession: 'Describe a recent situation that felt difficult. You can bring notes, ask for simpler explanations and tell the doctor if a topic feels hard to discuss.',
    preparation: ['Write down the main question you want answered.', 'Bring your current medicine list and relevant health history.', 'Think about how worry affects sleep, work or relationships.'],
    progress: 'At follow-up, discuss your daily functioning, worries, experience of care and any side effects. Agree on what to do if things become harder before the next visit.',
    faqs: [['Will I definitely be prescribed medication?', 'No. Recommendations follow assessment and a discussion of suitable options. Ask about alternatives and the reasons for any recommendation.'], ['Should I see a psychiatrist or a psychologist?', 'A psychiatrist is a medical doctor who can assess mental health and consider medication. A psychologist provides psychological assessment and therapy. Some people benefit from coordinated care.'], ['Do I need my partner at the first appointment?', 'You can start on your own. If you would like someone involved, discuss this with your clinician and agree what you are comfortable sharing.']],
    sources: [assessmentSource, therapySource, appointmentSource],
  },
  {
    section: 'psychiatry', slug: 'mood-and-sleep', title: 'Low mood, sleep & emotional wellbeing', icon: 'moon',
    summary: 'Learn what to expect when changes in mood, motivation or sleep are affecting your daily life.',
    reassurance: 'You do not need to know the cause or have a diagnosis before asking for an assessment.',
    experiences: ['Your mood or motivation feels different from usual.', 'Changes in sleep or energy make the day harder.', 'You are withdrawing from activities or people you usually care about.'],
    assessment: 'Your psychiatrist may ask about changes over time, daily functioning, physical health and previous treatment. They may also ask about safety and available support to understand what level of care is appropriate.',
    options: [['Make sense of the changes', 'Discuss the assessment, questions that remain and whether other investigations or support are needed.'], ['Consider care together', 'Talk through therapy, medication or other suitable support and what matters to you when choosing.'], ['Agree on follow-up', 'Clarify review arrangements and what to do if symptoms worsen before your next visit.']],
    firstSession: 'Tell the doctor what has changed and how a typical day feels. If remembering details is difficult, notes or a trusted person can help; discuss their involvement with the clinician.',
    preparation: ['Note roughly when changes started.', 'List medicines, previous treatment and relevant physical health concerns.', 'Write down your questions about care options and follow-up.'],
    progress: 'Reviews can cover mood, sleep, daily activities and your experience of treatment. Ask what changes need an earlier review rather than waiting for the next appointment.',
    faqs: [['Will I receive a diagnosis in one visit?', 'An assessment may offer an initial understanding, but further information or appointments can be needed. Ask what is known and what still needs assessment.'], ['Can I ask someone to join?', 'Yes, discuss this with your clinician. You can also ask to speak privately for part of the appointment.'], ['Is routine online booking suitable in an emergency?', 'No. If there is immediate danger or you cannot stay safe, seek urgent in-person help through local emergency services or the nearest emergency department.']],
    sources: [assessmentSource, appointmentSource],
  },
  {
    section: 'psychiatry', slug: 'medication-and-intimacy', title: 'Medication & intimacy concerns', icon: 'pill',
    summary: 'Discuss changes in desire, sexual function or energy while taking mental health medication.',
    reassurance: 'Sexual wellbeing is a valid part of your care. You can raise it directly with your prescribing clinician.',
    experiences: ['You noticed changes in desire or sexual function after starting treatment.', 'Side effects are affecting your comfort or relationships.', 'You want to understand your options while looking after your mental health.'],
    assessment: 'Your psychiatrist reviews the medicine, dose, timing of changes, other medicines and your health. Some antidepressants can affect sexual function, but the assessment should also consider other possible causes.',
    options: [['Describe the changes', 'Explain when they started and how they affect you so the clinician can review possible causes.'], ['Weigh options together', 'Ask about the benefits and risks of continuing or changing treatment. Any changes need individual medical advice.'], ['Arrange monitoring', 'Agree on follow-up for mood, side effects and any clinician-led treatment changes.']],
    firstSession: 'Bring your prescription or medicine list. Explain the concern in your own words, including whether it began before treatment or after a change.',
    preparation: ['List all medicines and supplements, with doses if known.', 'Note when treatment and symptoms changed.', 'Write down what you want to ask the prescribing clinician.'],
    progress: 'Follow-up checks how you feel mentally and physically and whether side effects have changed. Do not stop, skip or change antidepressant doses without advice from your prescriber.',
    faqs: [['Should I stop my antidepressant before the appointment?', 'No. Do not stop or change doses on your own. Speak to your prescriber about side effects and a safe plan.'], ['Can you guarantee a medicine without sexual side effects?', 'No. Effects differ between people. Your psychiatrist can discuss suitable options and their possible benefits and risks.'], ['Can another health issue cause similar changes?', 'Yes. Your clinician may consider physical health, mood, other medicines and further assessment where appropriate.']],
    sources: [medicationSource, appointmentSource],
  },
];

export const getCareGuide = (section, slug) => CARE_GUIDES.find(guide => guide.section === section && guide.slug === slug);
export const careGuidePath = guide => `/${guide.section}/${guide.slug}`;

// Carry a public guide reference, not patient-entered symptoms, in navigation state.
export const careBookingLink = guide => ({
  pathname: '/consult-sexologist',
  search: `?specialty=${encodeURIComponent(CARE_SECTIONS[guide.section].specialty)}`,
});
