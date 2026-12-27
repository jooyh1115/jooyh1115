# 보이는 모디오

국내 라디오와 보이는 라디오를 한 화면에서 보고 듣는 웹앱입니다.

Windows는 `start-windows.bat`, Mac은 `start-mac.command`를 더블클릭하면 켜집니다. 명령어로 켜려면:

```sh
npm install
npm start        # http://localhost:5173
npm test
```

같은 와이파이의 휴대폰에서도 쓰려면 `HOST=0.0.0.0 npm start`로 실행하고 컴퓨터의 IP로 접속합니다.
Node.js 20 이상이 필요합니다.

## 구성

- **보이는 라디오**: 방송사가 직접 내보내는 영상 8개(KBS·SBS·EBS)와 공식 유튜브 채널 35개를 3분마다 확인해 방송 중인 것만 보여줍니다. 여러 방송을 함께 틀 수 있고, 소리는 한 곳에서만 납니다.
- **바로 듣기**: 수도권 22개와 지역 MBC(대구·대전·목포·춘천 7개, 부산·광주·안동은 연결될 때만 표시). 초록 점은 연결됨, 빨간 고리는 연결 실패입니다.
- **전국 방송국**: 허가 방송국 205곳의 주파수. 바로 들을 수 없는 곳은 KBS 온에어나 방송사 홈페이지로 연결합니다.

## 데이터 고치기

| 파일 | 내용 |
|---|---|
| `data/streams.json` | 바로 듣기 채널. 고정 주소는 `url`, 방송 3사는 `resolver`와 `key` |
| `data/bora.json` | 방송사가 직접 내보내는 보이는 라디오 영상 |
| `data/visual.json` | 보이는 라디오 유튜브 채널 ID |
| `data/kmcc-radio-20260909.csv` | 방송미디어통신위원회 원본. 바꾼 뒤 `npm run build:stations` |

방송 주소는 공식 API 문서가 없어 방송사 사정으로 바뀔 수 있습니다. 서버는 자신이 서명한 주소만 중계합니다.
방송 저작권은 각 방송사에 있습니다. 개인 청취용이며, 외부에 공개 서비스하려면 방송사와 협의가 필요합니다.

## 안드로이드 앱

`android/`는 같은 화면을 휴대폰 안에서 돌리는 앱입니다. `RadioServer.java`가 `server.js`의 일을 대신하므로, 방송 주소 처리 방식을 바꾸면 두 곳을 함께 고쳐야 합니다. 채널 데이터와 화면은 공유합니다.

```sh
KEY_PASS=... android/build.sh <platforms/android-34> <build-tools> <서명 키.jks> radio-wall.apk
```

설치된 앱은 켤 때와 6시간마다 이 저장소의 `release/version.json`을 보고 새 버전을 받아 갑니다. 배포는 `public/changes.json` 맨 앞에 바뀐 내용을 적어 커밋한 뒤 `android/release.sh`를 실행하고 `release/`를 커밋·푸시하면 됩니다. 저장소가 공개 상태여야 하고, 처음과 같은 키로 서명해야 합니다.

## 로또 분석

`lotto/index.html`을 브라우저로 열면 되는 별도 앱입니다. 새 회차는 `node lotto/update-data.mjs`로 받습니다.
