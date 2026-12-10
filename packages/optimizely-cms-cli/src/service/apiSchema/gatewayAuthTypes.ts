// OAuth token response type (not part of Content API schema)
type OauthTokenResponse = {
  access_token: string;
  token_type: string;
  expires_in: number;
};

type OauthError = {
  code?: string;
  error?: string;
  error_description?: string;
};

/** OAuth paths (separate from Content API) */
export type OauthPaths = {
  '/oauth/token': {
    post: {
      requestBody: {
        content: {
          'application/json': {
            grant_type: string;
            client_id: string;
            client_secret: string;
          };
        };
      };
      responses: {
        200: {
          content: {
            'application/json': OauthTokenResponse;
          };
        };
        400: {
          content: {
            'application/json': OauthError;
          };
        };
      };
    };
  };
};
