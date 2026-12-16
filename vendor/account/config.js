// 바로 웹 앱의 공개 설정. 관리자 자격 증명과 다른 서비스의 앱 ID는 넣지 않는다.
window.BaroConfig = {
  firebase: {
    projectId: 'golfer-maker-mvp',
    authDomain: 'golfer-maker-mvp.firebaseapp.com',
    apiKey: 'AIzaSyBIIJUUw3kIhV8uiLGqJ-FGJO76eWDsIDM',
    appId: '1:653777966785:web:2a48cabbdcf7a8b455a640'
  },
  // Public SDK ingestion key, mk-demo-baro-align (934187).
  amplitude: { projectKey: 'efaa643dccf91b5196f35e380ebb9cf9', region: 'US' }
};
