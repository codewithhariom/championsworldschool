const target = 'http://127.0.0.1:' + process.env.SCHOOL_ADMIN_API_PORT;

module.exports = {
  '/api/social': { target },
  '/api/director': { target },
  '/api/contact': { target },
  '/api/admin/**': { target },
};
