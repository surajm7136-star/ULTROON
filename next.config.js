module.exports={
  reactStrictMode:true,
  experimental:{serverComponentsExternalPackages:["firebase-admin"]},
  async headers(){
    // API routes return data, not pages: keep them out of search results.
    return [{source:"/api/:path*",headers:[{key:"X-Robots-Tag",value:"noindex, nofollow"}]}];
  },
};
