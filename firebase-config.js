/* إعدادات Firebase — مش متظبطة.
   التطبيق شغال محلي بالكامل، والبيانات على الجهاز + النسخ الاحتياطي.
   لما يتعمل مشروع Firebase مخصص للمصنع، بتحط هنا إعدادات التطبيق من الكونسول،
   وبعدها المزامنة بتشتغل لوحدها.

   الشكل المطلوب:
   window.AGOOR_FIREBASE = {
     apiKey: "...",                     // من Project settings → Your apps → Web app
     authDomain: "<project>.firebaseapp.com",
     projectId: "<project>",
     storageBucket: "<project>.appspot.com",
     messagingSenderId: "...",
     appId: "...",
     loginEmail: "agoor@<project>.invalid"   // حساب واحد للتطبيق، الكود بيتغير من جوه التطبيق
   };
*/
window.AGOOR_FIREBASE = null;
