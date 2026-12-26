# Chalk

A monochrome workspace for project chats, drawn with [blackchalk](https://www.blackchalk.design/).

The public preview uses fictional exchanges. Its composer copies a draft instead of sending it. No private chat history, account credentials, or agent routing IDs are published.

On phones, open the project drawer to switch chats. In tablet landscape the project index stays open beside the conversation. Settings lets you scale the text and character together (85–125%) and tone down motion. The character uses the original charcoal drawing with its paper removed and its tones inverted.

## Run locally

```sh
npm ci
npm run dev
npm run build
```

`npm run build` produces `dist/index.html`, the standalone page deployed to GitHub Pages. Edit `app.jsx` and `style.css` rather than the generated `index.html`.

## بالعربي

Chalk واجهة لمحادثات المشاريع بتصميم طبشوري أبيض وأسود. النسخة العامة فيها محادثات تجريبية، ومربع الكتابة ينسخ المسودة من غير إرسال. من الإعدادات تقدر تكبّر الخط والشخصية مع بعض، أو تقلّل الحركة. سجل المحادثات الخاص وبيانات الدخول ومعرّفات الجلسات الحقيقية مش منشورة.

شغّل أوامر التثبيت والتشغيل اللي فوق لتجربة الموقع محليًا. الترخيص: MIT.
