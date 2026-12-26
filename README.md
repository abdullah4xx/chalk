# Chalk

A monochrome workspace for project chats, drawn with [blackchalk](https://www.blackchalk.design/).

The Pages shell includes the installable interface and settings. The signed-in workspace serves the same interface and keeps conversations and files on Cloudflare. A message may carry one file up to 256 KiB. The shell works offline; sending and reading private chat history need a network connection.

## Development

```sh
npm ci
npm run dev
npm run build
```

`app.jsx` contains the interface. `worker.mjs` implements the authenticated chat API. `schema.sql` and `migrate-live.sql` set up D1. Before deploying the Worker, supply `CHALK_DB_ID` in the build environment and set the `OWNER_PASSWORD` and `REPLY_KEY` as Worker secrets, never in source.

## بالعربي

Chalk واجهة طبشورية لمحادثات المشاريع. الإعدادات بتغيّر الحجم، وتعكس الأبيض والأسود، وتعرض المهارات. ثبت الواجهة من المتصفح لو زر التثبيت ظهر. فتح الواجهة ممكن من غير إنترنت، والمحادثات الخاصة والإرسال محتاجين اتصال. حد الملف الواحد ٢٥٦ كيلوبايت.

الترخيص: MIT.
