const languageQuestion = /(?:what|which|supported|available|speak|support|pes|theriy|teriy|enna|entha).*\b(?:languages?|tamil|english|tanglish|mozhi)\b|\b(?:languages?|tamil|english|tanglish|mozhi)\b.*(?:support|speak|pes|theriy|teriy|available)|(?:எந்த|என்ன).*மொழி|(?:தமிழ்|மொழி).*(?:பேச|ஆதர|தெரிய)/i;

export function languageSupportReply(message: string, language: 'en' | 'ta' | 'tanglish') {
  if (!languageQuestion.test(message)) return null;
  const replies = {
    en: 'I support English, Tamil (தமிழ்), and Tanglish — Tamil written in English letters. Choose your preferred language using the language selector above the chat.',
    ta: 'நான் ஆங்கிலம், தமிழ் மற்றும் Tanglish (ஆங்கில எழுத்துகளில் தமிழ்) ஆகிய மொழிகளில் உதவுவேன். அரட்டையின் மேலுள்ள மொழித் தேர்வில் உங்களுக்கு விருப்பமான மொழியைத் தேர்ந்தெடுக்கலாம்.',
    tanglish: 'Naan English, Tamil (தமிழ்), Tanglish moonu language-layum help pannuven. Tanglish-na English letters-la Tamil. Chat mela irukkura language selector-la unga preferred language-ai select pannalaam.',
  };
  return replies[language];
}
