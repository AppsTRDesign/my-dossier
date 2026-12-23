# Yapay zekânın sende bir dosyası var. Oku.

[English](README.md) · **Türkçe**

Kodlama ajanın ona yazdıklarının, açtığı dosyaların ve çalıştırdığı komutların kaydını tutuyor. ChatGPT de sohbetlerini saklıyor. `my-dossier` bunları senin hakkında gizli bir dosyaya çevirir.

```
npx my-dossier --lang tr
```

![Uydurma verilerle örnek rapor](docs/demo-tr.png)

## Dosyanda neler var

- **Ne gördü:** şifreler, API anahtarları ve e-posta adresleri, hep maskeli
- **Nerelere gitti:** projenin dışında açtığı dosyalar, bağlandığı siteler
- **Senin hakkında ne anlayabilir:** hangi saatlerde uyanıksın, kaç kez "hâlâ olmadı" dedin, kaç kez küfrettin
- **Neler iddia etti:** kayıtların desteklemediği her "testler geçti"
- **Paylaşım kartı:** içinde yalnızca sayılar var

![Uydurma verilerle paylaşım kartı](docs/card-tr.png)

Claude Code ve Codex kayıtlarını okur; kurmadan önceki kayıtlar da dahil.

## ChatGPT

1. ChatGPT'de **Ayarlar > Veri kontrolleri > Verileri dışa aktar** yolunu izle ve onayla. Bağlantının [gelmesi 7 günü bulabilir ve 24 saat geçerlidir](https://help.openai.com/en/articles/7260999-how-can-i-export-my-data-from-chatgpt).
2. Zip dosyasını ver. Açman gerekmez.

```
npx my-dossier chatgpt-export.zip --lang tr
```

Dosyanda ayrıca açtığın özel konular (sağlık, aşk, para, hukuk, iş, inanç), yazdığın telefon, kart, IBAN ve kimlik numaralarının sayısı ve dışa aktarımda varsa ChatGPT'nin senin hakkında taşıdığı not görünür. Konular kelime eşleştirmeyle bulunur; sayıları ipucu say. Silinmiş sohbetler dışa aktarımda yer almaz.

## Gizlilik

- Bilgisayarında çalışır; ağ kodu da bağımlılığı da yok. Bir test, ağı kesip komutun tamamını çalıştırır.
- Şifre ve anahtarlar rapora hiç yazılmaz, bir parçası bile.
- Raporun kendisi özeldir: proje adların, kısa mesajların ve özel konuların içinde geçer. `~/my-dossier/dossier.html` konumuna kaydedilir. Sayfayı değil, kartı paylaş.

## Söyleyemedikleri

Dosya, bu bilgisayarda kaydı tutulan oturumlardan geçenleri gösterir. Bir şirketin neyi sakladığını ya da sildiğini göstermez. Kalıp eşleştirme bir sırrı kaçırabilir ya da zararsız bir şeyi işaretleyebilir. Listede bir anahtar varsa, ait olduğu serviste yenile.

"Testler geçti" iddiası yalnızca şu durumlarda işaretlenir: oturumda hiç denetim yoksa, son denetim başarısızsa ya da ondan sonra kod değiştiyse. İşe başka ajan ya da araç karıştıysa "denetlenemedi" sayılır.

## Seçenekler

| Seçenek | Anlamı |
|---|---|
| `--lang en\|tr` | Raporun dili |
| `--out <dosya>` | Kaydedileceği yer |
| `--no-open` | Tarayıcıda açma |

Node.js 20 ya da üstü gerekir. Testler: `npm test`.

MIT lisansı
