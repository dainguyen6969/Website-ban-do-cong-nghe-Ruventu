import { useEffect, useState } from 'react';
import { apiRequest } from '../../../auth/backendAuth';

export default function useDocumentRequest(url, revision) {
  const [state, setState] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    apiRequest(url, options)
      .then((data) => {
        if (!controller.signal.aborted) setState({ url, revision, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ url, revision, error: error.message });
      });
    return () => controller.abort();
  }, [url, revision]);

  return state.url === url && state.revision === revision ? state : { loading: true };
}
