import React from 'react';
export class WebGLErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state={hasError:false,message:''}; }
  static getDerivedStateFromError(error){ return {hasError:true,message:error?String(error.message||error):'Unknown WebGL error'}; }
  componentDidCatch(error,info){ console.error('WebGLErrorBoundary:',error,info); }
  render(){ if(this.state.hasError){ return (<div className="error-box"><h2>3D Viewport Unavailable</h2><p style={{marginTop:8,fontSize:13}}>A WebGL or React rendering error occurred. On headless Linux or older GPUs, enable software WebGL or inspect the console.</p><pre style={{marginTop:12,fontSize:11,color:'#fca5a5',whiteSpace:'pre-wrap'}}>{this.state.message}</pre></div>); } return this.props.children; }
}
